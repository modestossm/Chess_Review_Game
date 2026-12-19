let openModalCount = 0;

export function registerOpenModal(): () => void {
  openModalCount += 1;
  return () => {
    openModalCount = Math.max(0, openModalCount - 1);
  };
}

export function hasOpenModal(): boolean {
  return openModalCount > 0;
}
