import type { ApprovedSafetyResource } from '../api/safety-resources';
import { phoneLink } from '../utils/phone-link';

export type SafetyResourceContent = Pick<ApprovedSafetyResource, 'name' | 'contactValue' | 'description' | 'sourceUrl'>;

/** One support resource as users see it; the admin page previews drafts with the same card (UC-28). */
export function SafetyResourceCard({ resource }: { resource: SafetyResourceContent }) {
  const tel = phoneLink(resource.contactValue);
  return (
    <div className="rounded-xl border-2 border-black bg-white p-3 text-xs break-words">
      <p className="font-space font-bold">{resource.name}</p>
      {resource.description && <p className="mt-1">{resource.description}</p>}
      {resource.contactValue && (tel ? (
        <a href={tel} aria-label={`Gọi ${resource.name}: ${resource.contactValue}`}
          className="mt-1 flex min-h-11 w-fit items-center text-base font-bold underline">
          {resource.contactValue}
        </a>
      ) : <p className="mt-1 font-semibold">{resource.contactValue}</p>)}
      <a href={resource.sourceUrl} target="_blank" rel="noopener noreferrer"
        className="mt-1 inline-block underline">Nguồn xác minh</a>
    </div>
  );
}
