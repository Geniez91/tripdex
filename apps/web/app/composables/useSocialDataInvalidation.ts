export function useSocialDataInvalidation() {
  const { scope } = usePrivateSession();
  const revisions = useState("private-social-revisions", () => ({
    session: scope.value.version,
    relationships: 0,
    visibility: 0,
    access: 0,
  }));

  function invalidate(kind: "relationships" | "visibility", accessChanged = true): void {
    const current = revisions.value.session === scope.value.version
      ? revisions.value
      : { session: scope.value.version, relationships: 0, visibility: 0, access: 0 };
    // Replace once so a mutation emits one coherent notification.
    revisions.value = {
      ...current,
      [kind]: current[kind] + 1,
      access: current.access + (accessChanged ? 1 : 0),
    };
  }

  return {
    relationshipsKey: computed(() => `${scope.value.version}:${revisions.value.session === scope.value.version ? revisions.value.relationships : 0}`),
    visibilityKey: computed(() => `${scope.value.version}:${revisions.value.session === scope.value.version ? revisions.value.visibility : 0}`),
    projectionKey: computed(() => `${scope.value.version}:${revisions.value.session === scope.value.version ? revisions.value.access : 0}`),
    invalidateRelationships: (accessChanged = true) => invalidate("relationships", accessChanged),
    invalidateVisibility: () => invalidate("visibility"),
  };
}
