export async function updateAutoSubmitWithConfirmation<T>(
  enabled: boolean,
  confirmEnable: () => Promise<boolean>,
  persist: (enabled: boolean) => Promise<T>,
): Promise<T | null> {
  if (enabled && !(await confirmEnable())) return null;
  return persist(enabled);
}
