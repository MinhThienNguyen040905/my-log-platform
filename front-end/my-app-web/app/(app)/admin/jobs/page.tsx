import { AdminJobsView } from '@/features/admin';

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; view?: string | string[] }> }) {
  const { status, view } = await searchParams;
  return <AdminJobsView view={view === 'system' ? 'system' : 'ai'} initialStatus={typeof status === 'string' ? status : undefined} />;
}
