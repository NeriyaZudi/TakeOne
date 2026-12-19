import { useState } from 'react'
import AddonEditor from './AddonEditor'
import CrewEditor from './CrewEditor'
import PackageEditor from './PackageEditor'
import PricingEditor from './PricingEditor'
import { GhostButton } from '../ui'

const TABS = [
  { id: 'packages', label: 'חבילות' },
  { id: 'addons', label: 'תוספות' },
  { id: 'pricing', label: 'תמחור' },
  { id: 'crew', label: 'צוות' },
]

export default function StepOffer() {
  const [tab, setTab] = useState('packages')
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <GhostButton
            key={item.id}
            className={`shrink-0 ${tab === item.id ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </GhostButton>
        ))}
      </div>
      {tab === 'packages' && <PackageEditor />}
      {tab === 'addons' && <AddonEditor />}
      {tab === 'pricing' && <PricingEditor />}
      {tab === 'crew' && <CrewEditor />}
    </div>
  )
}
