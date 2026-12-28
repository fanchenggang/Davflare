export interface BadgeState {
  active: boolean;
  offline: boolean;
}
export function instanceBadge(
  base: string,
  authorization: string | undefined,
  notify: (state: BadgeState) => void,
): {
  change(key: string | null): Promise<void>;
  refresh(): Promise<void>;
  stop(): void;
};
