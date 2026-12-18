<template>
  <main class="map-space py-6 py-md-10">
    <header class="mb-6">
      <h1>Ma carte</h1>
      <p>Ton monde, voyage après voyage.</p>
      <nav class="map-space-nav mt-4" aria-label="Ma carte">
        <NuxtLink to="/map" exact-active-class="is-current"><VIcon icon="mdi-compass-outline" size="18" aria-hidden="true" /> Atlas</NuxtLink>
        <NuxtLink to="/map/passport" exact-active-class="is-current"><VIcon icon="mdi-passport" size="18" aria-hidden="true" /> Passeport</NuxtLink>
        <NuxtLink to="/map/dex" exact-active-class="is-current"><VIcon icon="mdi-bookshelf" size="18" aria-hidden="true" /> Dex</NuxtLink>
        <NuxtLink to="/map/achievements" exact-active-class="is-current"><VIcon icon="mdi-medal-outline" size="18" aria-hidden="true" /> Succès</NuxtLink>
      </nav>
    </header>
    <NuxtPage />
  </main>
</template>

<style scoped>
.map-space h1 { font: 600 clamp(2rem, 4vw, 2.75rem)/1.15 Georgia, serif; }
.map-space header p { margin-top: 0.4rem; color: rgb(var(--v-theme-muted)); }
.map-space-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  border-bottom: 1px solid rgb(var(--v-theme-outline));
}
.map-space-nav a {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding-inline: 0.5rem;
  border-bottom: 2px solid transparent;
  color: rgb(var(--v-theme-muted));
  text-decoration: none;
}
@media (max-width: 599px) {
  .map-space-nav { column-gap: 0.25rem; }
  .map-space-nav a { padding-inline: 0.375rem; }
}
.map-space-nav a:hover, .map-space-nav a.is-current { color: rgb(var(--v-theme-primary)); }
.map-space-nav a.is-current { border-color: currentColor; font-weight: 650; }
.map-space-nav a:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -2px; }
</style>