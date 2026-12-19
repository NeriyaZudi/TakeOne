/**
 * Minimal in-memory Firestore covering the Admin SDK calls used by the
 * WhatsApp functions: nested doc refs, get/set/update, and transactions.
 */
function applyTransform(current, value) {
  switch (value?.constructor?.name) {
    case 'ServerTimestampTransform':
      return new Date()
    case 'NumericIncrementTransform':
      return (current || 0) + value.operand
    default:
      return value
  }
}

function applyUpdate(target, data) {
  const next = structuredClone(target)
  for (const [key, value] of Object.entries(data)) {
    const parts = key.split('.')
    let node = next
    for (const part of parts.slice(0, -1)) {
      node[part] = node[part] && typeof node[part] === 'object' ? node[part] : {}
      node = node[part]
    }
    const leaf = parts.at(-1)
    if (value?.constructor?.name === 'DeleteTransform') delete node[leaf]
    else if (value && typeof value === 'object' && value.constructor === Object) {
      node[leaf] = applyUpdate({}, value)
    } else node[leaf] = applyTransform(node[leaf], value)
  }
  return next
}

export function createFakeFirestore(initial = {}) {
  const docs = new Map(Object.entries(initial).map(([path, data]) => [path, structuredClone(data)]))

  function snapshot(path) {
    const data = docs.get(path)
    return {
      id: path.split('/').at(-1),
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : structuredClone(data)),
    }
  }

  function write(path, kind, data, options) {
    const exists = docs.has(path)
    if (kind === 'create' && exists) throw new Error(`ALREADY_EXISTS: ${path}`)
    if (kind === 'update' && !exists) throw new Error(`NOT_FOUND: ${path}`)
    const base = kind === 'update' || options?.merge ? docs.get(path) || {} : {}
    docs.set(path, applyUpdate(base, data))
  }

  function doc(path) {
    return {
      path,
      id: path.split('/').at(-1),
      collection: (name) => collection(`${path}/${name}`),
      get: async () => snapshot(path),
      set: async (data, options) => write(path, 'set', data, options),
      update: async (data) => write(path, 'update', data),
      delete: async () => docs.delete(path),
    }
  }

  function valueAt(data, field) {
    return field.split('.').reduce((node, key) => (node == null ? undefined : node[key]), data)
  }

  function comparable(value) {
    if (value instanceof Date) return value.getTime()
    if (typeof value?.toMillis === 'function') return value.toMillis()
    if (typeof value === 'number') return value
    return null
  }

  function matches(data, [field, op, expected]) {
    const current = valueAt(data, field)
    if (op === '==') return current === expected
    if (op === '<=') {
      const left = comparable(current)
      const right = comparable(expected)
      return left != null && right != null && left <= right
    }
    throw new Error(`Unsupported operator ${op}`)
  }

  function collection(path) {
    const filters = []
    const api = {
      doc: (id) => doc(`${path}/${id}`),
      where(field, op, value) {
        filters.push([field, op, value])
        return api
      },
      async get() {
        const ids = [...docs.keys()]
          .filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'))
          .map((key) => key.slice(path.length + 1))
          .filter((id) => filters.every((filter) => matches(docs.get(`${path}/${id}`), filter)))
        return { docs: ids.map((id) => ({ ...snapshot(`${path}/${id}`), ref: doc(`${path}/${id}`) })) }
      },
    }
    return api
  }

  return {
    docs,
    read: (path) => docs.get(path),
    collection,
    batch() {
      const deletes = []
      return {
        delete: (ref) => deletes.push(ref.path),
        commit: async () => deletes.forEach((path) => docs.delete(path)),
      }
    },
    async runTransaction(fn) {
      const writes = []
      const transaction = {
        get: async (ref) => snapshot(ref.path),
        create: (ref, data) => writes.push([ref.path, 'create', data]),
        update: (ref, data) => writes.push([ref.path, 'update', data]),
        set: (ref, data, options) => writes.push([ref.path, 'set', data, options]),
      }
      const result = await fn(transaction)
      for (const [path, kind, data, options] of writes) write(path, kind, data, options)
      return result
    },
  }
}
