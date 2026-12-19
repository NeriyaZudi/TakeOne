import WhatsAppConnectionCard from '../components/settings/WhatsAppConnectionCard'

export default function Settings() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Settings
        </h1>
        <p className="mt-1 text-slate-500">Manage the services connected to your studio.</p>
      </div>
      <WhatsAppConnectionCard />
    </div>
  )
}
