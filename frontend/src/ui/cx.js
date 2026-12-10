/** Join class names, skipping anything falsy. */
export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}
