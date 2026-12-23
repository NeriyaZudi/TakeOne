import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
let autoId = 0

function setProject(studioId, id, data) {
  store.set(`studios/${studioId}/projects/${id}`, { ...data })
}

function collectionDocs(path) {
  const prefix = `${path}/`
  return [...store.entries()]
    .filter(([docPath]) => docPath.startsWith(prefix) && !docPath.slice(prefix.length).includes('/'))
    .map(([docPath, data]) => {
      const id = docPath.slice(prefix.length)
      return { id, data: () => ({ ...data }) }
    })
}

vi.mock('./firebase', () => ({ db: {} }))

vi.mock('firebase/firestore', () => ({
  collection: (_db, ...segments) => ({ path: segments.join('/') }),
  doc: (_db, ...segments) => ({ path: segments.join('/'), id: segments.at(-1) }),
  query: (col, ...constraints) => ({ path: col.path, constraints }),
  where: (field, op, value) => ({ type: 'where', field, op, value }),
  serverTimestamp: () => 'SERVER_TIMESTAMP',
  getDocs: vi.fn(async (ref) => {
    let docs = collectionDocs(ref.path)
    for (const constraint of ref.constraints || []) {
      if (constraint.type === 'where' && constraint.op === '==') {
        docs = docs.filter((item) => item.data()[constraint.field] === constraint.value)
      }
    }
    return { empty: docs.length === 0, docs }
  }),
  getDoc: vi.fn(async (ref) => {
    const data = store.get(ref.path)
    return {
      id: ref.id,
      exists: () => data != null,
      data: () => (data ? { ...data } : undefined),
    }
  }),
  addDoc: vi.fn(async (col, data) => {
    autoId += 1
    const id = `proj-${autoId}`
    store.set(`${col.path}/${id}`, { ...data })
    return { id }
  }),
}))

const {
  buildProjectFromLead,
  createOrOpenProjectFromLead,
  dateConflictMessage,
  findDateConflicts,
  getProjects,
  hasDateConflict,
  normalizeProject,
  PROJECT_STATUS,
  sortProjectsByEventDate,
} = await import('./projectService')

const STUDIO = 'studio-1'

function wonLead(overrides = {}) {
  return {
    id: 'lead-1',
    name: 'Dana Levi',
    profileName: 'Dana',
    phoneE164: '+972501111111',
    eventDate: '2026-06-12',
    eventType: 'wedding',
    status: 'WON',
    proposal: {
      eventDate: '2026-06-12',
      eventType: 'wedding',
      packageId: 'pkg-1',
      packageName: 'Full wedding',
    },
    ...overrides,
  }
}

describe('sortProjectsByEventDate', () => {
  it('sorts by event date ascending and puts undated projects last', () => {
    const sorted = sortProjectsByEventDate([
      { id: 'c', eventDate: '2026-12-10', createdAt: { seconds: 3 } },
      { id: 'a', eventDate: '2026-06-01', createdAt: { seconds: 1 } },
      { id: 'u', eventDate: null, createdAt: { seconds: 9 } },
      { id: 'b', eventDate: '2026-09-15', createdAt: { seconds: 2 } },
    ])
    expect(sorted.map((project) => project.id)).toEqual(['a', 'b', 'c', 'u'])
  })
})

describe('date conflicts', () => {
  const projects = [
    { id: 'p1', leadId: 'lead-1', eventDate: '2026-06-12' },
    { id: 'p2', leadId: 'lead-2', eventDate: '2026-06-12' },
    { id: 'p3', leadId: 'lead-3', eventDate: '2026-07-01' },
  ]

  it('warns when another project is already on that date', () => {
    expect(findDateConflicts(projects, '2026-06-12', { excludeLeadId: 'lead-1' })).toEqual([
      projects[1],
    ])
    expect(hasDateConflict(projects, '2026-06-12', { excludeId: 'p1' })).toBe(true)
  })

  it('does not warn when the date is free or missing', () => {
    expect(findDateConflicts(projects, '2026-08-20')).toEqual([])
    expect(findDateConflicts(projects, null)).toEqual([])
    expect(hasDateConflict(projects, '2026-07-01', { excludeId: 'p3' })).toBe(false)
  })

  it('names the conflicting date in the warning copy', () => {
    expect(dateConflictMessage('2026-06-12')).toMatch(/already booked/)
    expect(dateConflictMessage('2026-06-12')).toMatch(/2026/)
  })
})

describe('buildProjectFromLead', () => {
  it('copies client, date, type, and package from a won lead and starts booked', () => {
    expect(buildProjectFromLead(wonLead())).toMatchObject({
      leadId: 'lead-1',
      clientName: 'Dana Levi',
      eventDate: '2026-06-12',
      eventType: 'wedding',
      packageId: 'pkg-1',
      packageName: 'Full wedding',
      status: PROJECT_STATUS.BOOKED,
    })
  })

  it('falls back to the profile name or phone when the client name is missing', () => {
    expect(buildProjectFromLead(wonLead({ name: null })).clientName).toBe('Dana')
    expect(buildProjectFromLead(wonLead({ name: null, profileName: null })).clientName).toBe(
      '+972501111111',
    )
  })
})

describe('normalizeProject', () => {
  it('reads clientName from the Cloud Function name field and maps ACTIVE to booked', () => {
    expect(normalizeProject('p1', {
      name: 'Noa',
      leadId: 'lead-9',
      status: 'ACTIVE',
      eventDate: '2026-05-01',
    })).toMatchObject({
      id: 'p1',
      clientName: 'Noa',
      status: 'booked',
      leadId: 'lead-9',
    })
  })
})

describe('createOrOpenProjectFromLead', () => {
  beforeEach(() => {
    store.clear()
    autoId = 0
  })

  it('creates a booked project from a won lead', async () => {
    const result = await createOrOpenProjectFromLead(STUDIO, wonLead())
    expect(result.created).toBe(true)
    expect(result.dateConflict).toBe(false)
    expect(result.project).toMatchObject({
      id: 'proj-1',
      leadId: 'lead-1',
      clientName: 'Dana Levi',
      status: 'booked',
      packageId: 'pkg-1',
    })
    const listed = await getProjects(STUDIO)
    expect(listed).toHaveLength(1)
  })

  it('returns the existing project for a leadId instead of creating a duplicate', async () => {
    setProject(STUDIO, 'existing', {
      leadId: 'lead-1',
      clientName: 'Dana Levi',
      eventDate: '2026-06-12',
      eventType: 'wedding',
      status: 'booked',
    })

    const first = await createOrOpenProjectFromLead(STUDIO, wonLead())
    const second = await createOrOpenProjectFromLead(STUDIO, wonLead())

    expect(first.created).toBe(false)
    expect(second.created).toBe(false)
    expect(first.project.id).toBe('existing')
    expect(second.project.id).toBe('existing')
    expect(await getProjects(STUDIO)).toHaveLength(1)
  })

  it('opens a project already created for the lead.projectId', async () => {
    setProject(STUDIO, 'from-payment', {
      leadId: 'lead-1',
      name: 'Dana Levi',
      eventDate: '2026-06-12',
      status: 'ACTIVE',
    })

    const result = await createOrOpenProjectFromLead(
      STUDIO,
      wonLead({ projectId: 'from-payment' }),
    )
    expect(result.created).toBe(false)
    expect(result.project.id).toBe('from-payment')
    expect(result.project.status).toBe('booked')
  })

  it('warns without blocking when another studio project shares the event date', async () => {
    setProject(STUDIO, 'other', {
      leadId: 'lead-other',
      clientName: 'Someone Else',
      eventDate: '2026-06-12',
      status: 'booked',
    })

    const result = await createOrOpenProjectFromLead(STUDIO, wonLead())
    expect(result.created).toBe(true)
    expect(result.dateConflict).toBe(true)
    expect(result.project.leadId).toBe('lead-1')
    expect(await getProjects(STUDIO)).toHaveLength(2)
  })

  it('lists the studio projects sorted by event date', async () => {
    setProject(STUDIO, 'later', {
      leadId: 'lead-b',
      clientName: 'B',
      eventDate: '2026-11-01',
      status: 'booked',
    })
    setProject(STUDIO, 'sooner', {
      leadId: 'lead-a',
      clientName: 'A',
      eventDate: '2026-03-01',
      status: 'booked',
    })
    setProject(STUDIO, 'undated', {
      leadId: 'lead-c',
      clientName: 'C',
      eventDate: null,
      status: 'booked',
    })

    expect((await getProjects(STUDIO)).map((project) => project.id)).toEqual([
      'sooner',
      'later',
      'undated',
    ])
  })
})
