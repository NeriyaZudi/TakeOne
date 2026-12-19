import { useCallback, useEffect, useState } from 'react'
import { PackagePlus, Plus } from 'lucide-react'
import PackageCard from '../components/packages/PackageCard'
import PackageModal from '../components/packages/PackageModal'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../context/AuthContext'
import {
  createPackage,
  deletePackage,
  getPackages,
  updatePackage,
} from '../lib/packageService'

export default function Packages() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const [packages, setPackages] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [packageToEdit, setPackageToEdit] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [deletingId, setDeletingId] = useState(null)

  const loadPackages = useCallback(async () => {
    if (!uid) {
      setPackages([])
      setLoading(false)
      return
    }

    setLoading(true)
    setFetchError('')
    try {
      const result = await getPackages(uid)
      setPackages(result)
    } catch (error) {
      console.error('Failed to load packages:', error)
      setFetchError('Could not load packages. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [uid])

  useEffect(() => {
    let cancelled = false

    async function refresh() {
      await Promise.resolve()
      if (!cancelled) await loadPackages()
    }

    void refresh()
    return () => {
      cancelled = true
    }
  }, [loadPackages])

  function openCreate() {
    setPackageToEdit(null)
    setSaveError('')
    setModalOpen(true)
  }

  function openEdit(pkg) {
    setPackageToEdit(pkg)
    setSaveError('')
    setModalOpen(true)
  }

  function closeModal() {
    if (saving) return
    setModalOpen(false)
    setPackageToEdit(null)
    setSaveError('')
  }

  async function handleSave(formData) {
    if (!currentUser?.uid) {
      setSaveError('You must be signed in to save a package.')
      return
    }
    if (!formData.packageName) {
      setSaveError('Package name is required.')
      return
    }

    setSaving(true)
    setSaveError('')
    try {
      if (packageToEdit) {
        await updatePackage(packageToEdit.id, formData)
      } else {
        await createPackage({
          ...formData,
          freelancerUid: currentUser.uid,
        })
      }
      setModalOpen(false)
      setPackageToEdit(null)
      await loadPackages()
    } catch (error) {
      console.error('Failed to save package:', error)
      setSaveError('Could not save package. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(pkg) {
    const confirmed = window.confirm(
      `Delete “${pkg.packageName}”? This cannot be undone.`,
    )
    if (!confirmed) return

    setDeletingId(pkg.id)
    try {
      await deletePackage(pkg.id)
      setPackages((prev) => prev.filter((item) => item.id !== pkg.id))
    } catch (error) {
      console.error('Failed to delete package:', error)
      setFetchError('Could not delete that package. Please try again.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Packages
          </h1>
          <p className="mt-1 text-slate-500">
            Create and manage the service packages you offer clients.
          </p>
        </div>
        <div className="w-fit">
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create New Package
          </Button>
        </div>
      </div>

      {fetchError && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {fetchError}
        </p>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <div
              key={key}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : packages.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No packages yet"
          description="Create your first service package so clients can see what you offer."
        >
          <div className="mt-5 w-fit">
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Create New Package
            </Button>
          </div>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {packages.map((pkg) => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              onEdit={openEdit}
              onDelete={handleDelete}
              deleting={deletingId === pkg.id}
            />
          ))}
        </div>
      )}

      <PackageModal
        key={modalOpen ? packageToEdit?.id || 'new' : 'closed'}
        open={modalOpen}
        packageToEdit={packageToEdit}
        saving={saving}
        error={saveError}
        onClose={closeModal}
        onSubmit={handleSave}
      />
    </div>
  )
}
