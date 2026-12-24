import { AdminJobsView } from '@/features/admin';

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { status } = await searchParams;
  return <AdminJobsView initialStatus={typeof status === 'string' ? status : undefined} />;
}
