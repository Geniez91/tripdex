export function useTravelFactsInvalidation() {
  const revision = useState<number>("private-travel-facts-revision", () => 0);
  const { scope } = usePrivateSession();
  const trips = useTrips();
  const progression = useProgression();
  const achievements = useAchievements();

  function invalidate(): void {
    trips.invalidate();
    progression.invalidate();
    achievements.invalidate();
    revision.value++;
  }

  return {
    revision: readonly(revision),
    cacheKey: computed(() => `${scope.value.version}:${revision.value}`),
    invalidate,
  };
}
