/** `tel:` link when the contact is one phone number; the same rule as the mobile app and the backend (UC-28). */
export function phoneLink(contactValue: string | null): string | null {
  const compact = (contactValue ?? '').replace(/[ ().-]/g, '');
  return /^\+?[0-9]{3,15}$/.test(compact) ? `tel:${compact}` : null;
}
