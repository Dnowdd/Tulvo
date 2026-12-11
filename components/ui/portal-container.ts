export function dialogContainer(anchor: HTMLElement | null) {
  return anchor?.closest("dialog") ?? undefined;
}
