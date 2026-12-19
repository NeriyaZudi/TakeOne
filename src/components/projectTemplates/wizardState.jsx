import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AUTOSAVE_MS } from '../../lib/projectTemplates/constants'
import { normalizeTemplate } from '../../lib/projectTemplates/defaults'
import { getProjectTemplate, saveProjectTemplate } from '../../lib/projectTemplates/service'
import { inspectTemplate } from '../../lib/projectTemplates/validation'

const WizardContext = createContext(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useTemplateWizard() {
  const value = useContext(WizardContext)
  if (!value) throw new Error('useTemplateWizard must be used inside the wizard')
  return value
}

export function TemplateWizardProvider({ studioId, templateId, readOnly, children }) {
  const [template, setTemplate] = useState(null)
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState('idle')
  const [dirty, setDirty] = useState(false)
  const templateRef = useRef(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const readOnlyRef = useRef(readOnly)

  useEffect(() => {
    templateRef.current = template
  }, [template])

  useEffect(() => {
    readOnlyRef.current = readOnly
  }, [readOnly])

  useEffect(() => {
    let cancelled = false
    async function load() {
      await Promise.resolve()
      if (cancelled) return
      if (!studioId || !templateId) {
        setLoading(false)
        setError('אין סטודיו פעיל')
        return
      }
      setLoading(true)
      setError('')
      try {
        const loaded = await getProjectTemplate(studioId, templateId)
        if (cancelled) return
        if (!loaded) {
          setTemplate(null)
          setError('התבנית לא נמצאה')
        } else {
          setTemplate(loaded)
          setStep(loaded.wizardStep || 0)
        }
      } catch (loadError) {
        console.error('Failed to load template:', loadError)
        if (!cancelled) setError('לא ניתן לטעון את התבנית. נסו שוב.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [studioId, templateId])

  const flush = useCallback(async () => {
    if (readOnlyRef.current || savingRef.current || !dirtyRef.current || !templateRef.current || !studioId) return
    savingRef.current = true
    dirtyRef.current = false
    setDirty(false)
    setSaveState('saving')
    const current = templateRef.current
    const next = { ...current, revision: current.revision + 1 }
    try {
      await saveProjectTemplate(studioId, next)
      setTemplate((prev) => (prev ? { ...prev, revision: next.revision, updatedAtMs: Date.now() } : prev))
      setSaveState('saved')
    } catch (saveError) {
      console.error('Failed to save template:', saveError)
      dirtyRef.current = true
      setDirty(true)
      setSaveState('error')
    } finally {
      savingRef.current = false
    }
  }, [studioId])

  useEffect(() => {
    if (!dirty || readOnly) return undefined
    const timer = setTimeout(() => {
      void flush()
    }, AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [dirty, template, readOnly, flush])

  const update = useCallback((recipe) => {
    if (readOnlyRef.current) return
    setTemplate((current) => {
      if (!current) return current
      const draft = recipe(structuredClone(current))
      return normalizeTemplate({ ...draft, revision: current.revision })
    })
    dirtyRef.current = true
    setDirty(true)
    setSaveState('idle')
  }, [])

  const goToStep = useCallback(
    (nextStep) => {
      setStep(nextStep)
      if (!readOnlyRef.current) {
        update((draft) => {
          draft.wizardStep = nextStep
          return draft
        })
      }
    },
    [update],
  )

  const saveWith = useCallback(
    async (recipe) => {
      const current = templateRef.current
      if (!current || readOnlyRef.current || !studioId) return null
      const next = normalizeTemplate({
        ...recipe(structuredClone(current)),
        revision: current.revision + 1,
      })
      templateRef.current = next
      setTemplate(next)
      dirtyRef.current = false
      setDirty(false)
      setSaveState('saving')
      try {
        await saveProjectTemplate(studioId, next)
        setTemplate((prev) => (prev ? { ...prev, updatedAtMs: Date.now() } : prev))
        setSaveState('saved')
        return next
      } catch (saveError) {
        console.error('Failed to save template:', saveError)
        dirtyRef.current = true
        setDirty(true)
        setSaveState('error')
        return null
      }
    },
    [studioId],
  )

  const issues = useMemo(() => (template ? inspectTemplate(template) : []), [template])

  const value = useMemo(
    () => ({
      template,
      step,
      loading,
      error,
      saveState,
      readOnly,
      issues,
      update,
      goToStep,
      flush,
      saveWith,
      setTemplate,
    }),
    [template, step, loading, error, saveState, readOnly, issues, update, goToStep, flush, saveWith],
  )

  return <WizardContext.Provider value={value}>{children}</WizardContext.Provider>
}
