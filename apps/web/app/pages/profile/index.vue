<script setup lang="ts">
import ResidenceEditor from "~/components/profile/ResidenceEditor.vue";

const auth = useAuth();

async function logout() {
  try {
    await auth.logout();
    await navigateTo("/");
  } catch {
    // The session keeps the error available for retry.
  }
}
</script>

<template>
  <section class="profile-overview" aria-labelledby="profile-overview-title">
    <ClientOnly>
      <header v-if="auth.profile.value" class="traveler-identity d-flex align-center ga-4">
        <div class="traveler-mark" aria-hidden="true">
          {{ auth.profile.value.username.slice(0, 2).toUpperCase() }}
        </div>
        <div>
          <span class="eyebrow">Profil voyageur</span>
          <h2 id="profile-overview-title">@{{ auth.profile.value.username }}</h2>
        </div>
      </header>
      <div class="profile-preferences">
        <ResidenceEditor />
      </div>
      <p v-if="auth.error.value" class="feedback error mt-4" role="alert">
        Déconnexion ou session indisponible. Réessayez.
      </p>
      <button v-if="auth.profile.value" class="text-button sign-out mt-6" type="button" @click="logout">
        Se déconnecter
      </button>
    </ClientOnly>
  </section>
</template>

<style scoped>
.traveler-identity { padding-block: 0.75rem 1.5rem; }
.traveler-identity h2 {
  font: 600 clamp(1.45rem, 4vw, 2rem)/1.2 Georgia, serif;
  overflow-wrap: anywhere;
}
.traveler-mark {
  display: grid;
  place-items: center;
  flex: 0 0 3rem;
  min-height: 3rem;
  border: 1px solid rgb(var(--v-theme-outline));
  border-radius: 50%;
  color: rgb(var(--v-theme-primary));
  font: 600 1.05rem Georgia, serif;
}
.profile-preferences {
  max-inline-size: 38rem;
  border-block: 1px solid rgb(var(--v-theme-outline));
}
.sign-out { min-height: 44px; }
</style>