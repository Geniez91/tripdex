<template>
  <main class="profile-space py-6 py-md-10">
    <header class="mb-6">
      <h1>Profil</h1>
      <p>Tes repères et tes envies de voyage.</p>
      <nav class="profile-space-nav mt-4" aria-label="Profil">
        <NuxtLink to="/profile" exact-active-class="is-current"><VIcon icon="mdi-account-outline" size="18" aria-hidden="true" /> Aperçu</NuxtLink>
        <NuxtLink to="/profile/favorites" exact-active-class="is-current"><VIcon icon="mdi-heart-outline" size="18" aria-hidden="true" /> Favoris</NuxtLink>
        <NuxtLink to="/profile/want-to-go" exact-active-class="is-current"><VIcon icon="mdi-bookmark-outline" size="18" aria-hidden="true" /> À faire</NuxtLink>
        <NuxtLink to="/profile/activity" exact-active-class="is-current"><VIcon icon="mdi-timeline-outline" size="18" aria-hidden="true" /> Activité</NuxtLink>
        <NuxtLink to="/profile/connections" exact-active-class="is-current"><VIcon icon="mdi-account-multiple-outline" size="18" aria-hidden="true" /> Relations</NuxtLink>
      </nav>
    </header>
    <NuxtPage />
  </main>
</template>

<style scoped>
.profile-space h1 { font: 600 clamp(2rem, 4vw, 2.75rem)/1.15 Georgia, serif; }
.profile-space header p { margin-top: 0.4rem; color: rgb(var(--v-theme-muted)); }
.profile-space-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  border-bottom: 1px solid rgb(var(--v-theme-outline));
}
.profile-space-nav a {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding-inline: 0.5rem;
  border-bottom: 2px solid transparent;
  color: rgb(var(--v-theme-muted));
  text-decoration: none;
}
.profile-space-nav a:hover, .profile-space-nav a.is-current { color: rgb(var(--v-theme-primary)); }
.profile-space-nav a.is-current { border-color: currentColor; font-weight: 650; }
.profile-space-nav a:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -2px; }
</style>