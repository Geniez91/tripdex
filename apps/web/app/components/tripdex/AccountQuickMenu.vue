<script setup lang="ts">
const auth = useAuth();
const route = useRoute();
const open = ref(false);
const personalSpace = computed(() => route.path === "/profile" || route.path.startsWith("/profile/"));
const signingOut = ref(false);
const failed = ref(false);
const initials = computed(() => auth.profile.value?.username.slice(0, 2).toUpperCase() ?? "");
watch(() => route.fullPath, () => { open.value = false; });
watch(() => auth.sessionVersion.value, () => {
  open.value = false;
  failed.value = false;
});

async function logout() {
  open.value = false;
  signingOut.value = true;
  failed.value = false;
  try {
    await auth.logout();
    await navigateTo("/");
  } catch {
    failed.value = true;
  } finally {
    signingOut.value = false;
  }
}
</script>

<template>
  <div class="account-quick-menu">
    <VMenu v-model="open" location="bottom end" :offset="8">
      <template #activator="{ props }">
        <button v-bind="props" class="account-trigger" type="button"
          :aria-current="personalSpace ? 'location' : undefined" :class="{ 'is-personal': personalSpace }"
          aria-label="Mon compte et mes raccourcis" :disabled="signingOut">
          <span v-if="initials" aria-hidden="true">{{ initials }}</span>
          <VIcon v-else icon="mdi-account-outline" size="22" aria-hidden="true" />
        </button>
      </template>
      <VList class="account-menu" aria-label="Raccourcis personnels" elevation="0">
        <div class="account-identity px-4 py-3">
          <span class="account-monogram" aria-hidden="true">{{ initials }}</span>
          <strong>@{{ auth.profile.value?.username }}</strong>
        </div>
        <VDivider class="my-2" />
        <VListItem to="/profile" title="Mon profil" :exact="true" @click="open = false">
          <template #prepend><VIcon icon="mdi-account-outline" aria-hidden="true" /></template>
        </VListItem>
        <VListItem to="/profile/favorites" title="Favoris" @click="open = false">
          <template #prepend><VIcon icon="mdi-heart-outline" aria-hidden="true" /></template>
        </VListItem>
        <VListItem to="/profile/want-to-go" title="À faire" @click="open = false">
          <template #prepend><VIcon icon="mdi-bookmark-outline" aria-hidden="true" /></template>
        </VListItem>
        <VDivider class="my-2" />
        <VListItem tag="button" class="account-logout" title="Se déconnecter" @click="logout">
          <template #prepend><VIcon icon="mdi-logout" aria-hidden="true" /></template>
        </VListItem>
      </VList>
    </VMenu>
    <p v-if="failed" class="account-error" role="alert">
      Déconnexion impossible. Réessaie depuis le menu ou ton profil.
    </p>
  </div>
</template>

<style scoped>
.account-quick-menu { position: relative; }
.account-trigger, .account-monogram {
  display: inline-grid;
  place-items: center;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 50%;
  color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-surface));
  font: 600 0.9rem Georgia, serif;
}
.account-trigger { width: 44px; height: 44px; cursor: pointer; }
.account-trigger.is-personal {
  border: 2px solid rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), .065);
}
.account-trigger:hover { border-color: rgb(var(--v-theme-primary)); }
.account-trigger:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.account-menu {
  inline-size: min(17rem, calc(100vw - 2rem));
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-ink));
  box-shadow: 0 5px 22px rgba(var(--v-theme-ink), .1);
}
.account-identity { display: flex; align-items: center; gap: 0.65rem; }
.account-identity strong { min-width: 0; overflow-wrap: anywhere; font: 600 1rem Georgia, serif; }
.account-monogram { flex: 0 0 32px; height: 32px; }
.account-menu :deep(.v-list-item) { min-height: 44px; color: rgb(var(--v-theme-primary)); }
.account-menu :deep(.v-list-item:focus-visible) { outline: 2px solid currentColor; outline-offset: -3px; }
.account-menu :deep(.v-list-item__prepend > .v-icon) { margin-inline-end: 12px; }
.account-menu .account-logout { width: 100%; text-align: start; color: rgb(var(--v-theme-muted)); }
.account-menu .account-logout:hover { color: rgb(var(--v-theme-travel-action)); }
.account-error {
  position: absolute;
  inset-inline-end: 0;
  z-index: 110;
  width: min(18rem, calc(100vw - 2rem));
  padding: 0.75rem;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-error));
  border: 1px solid rgb(var(--v-theme-outline));
}
</style>
