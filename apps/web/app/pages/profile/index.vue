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
    <h2 id="profile-overview-title">Aperçu</h2>
    <ClientOnly>
      <p v-if="auth.profile.value" class="profile-name mt-3">@{{ auth.profile.value.username }}</p>
      <ResidenceEditor />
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
.profile-name { font: 600 1.3rem Georgia, serif; }
.sign-out { min-height: 44px; }
</style>