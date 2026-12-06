<script setup lang="ts">
import { companyName } from '~~/shared/branding'
import { formatNaira } from '~/utils/roles'

definePageMeta({ layout: 'public' })

const { data, error } = await useFetch('/api/projects')
</script>

<template>
  <div class="landing">
    <main>
      <section class="landing-hero">
        <h1>Find your next property</h1>
        <p>Explore {{ companyName }} developments and connect with an investment advisor.</p>
        <div class="actions landing-actions">
          <a href="#projects" class="button landing-primary">Browse properties</a>
          <NuxtLink to="/interest">Make an enquiry</NuxtLink>
          <NuxtLink to="/interest?type=inspection">Book an inspection</NuxtLink>
        </div>
      </section>
      <section id="projects" class="content">
        <h2>Available projects</h2>
        <p v-if="error">The project catalogue is temporarily unavailable.</p>
        <p v-else-if="!data?.projects.length">There are no active projects at the moment.</p>
        <div v-else class="cards">
          <article v-for="project in data.projects" :key="project.id" class="panel stack">
            <img v-if="project.image_url" :src="project.image_url" alt="" loading="lazy">
            <p class="eyebrow">{{ project.category }} · {{ project.location }}</p>
            <h3>{{ project.name }}</h3>
            <p v-if="project.description">{{ project.description }}</p>
            <strong>{{ formatNaira(project.standard_price) }}</strong>
            <NuxtLink :to="{ path: '/interest', query: { project: project.id } }">Enquire about this project</NuxtLink>
          </article>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.landing {
  --landing-hero-height: clamp(32rem, 72svh, 48rem);
}
.landing-hero {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 1.25rem;
  min-height: var(--landing-hero-height);
  padding: 3rem 1.25rem;
  background: linear-gradient(180deg, #101b18ba 0%, #101b1899 45%, #101b18d9 100%),
    #23352d url('/hall-7-architecture.jpg') center / cover no-repeat;
  color: #fff;
  text-align: center;
}
.landing-hero h1 {
  max-width: 13ch;
  margin: 0;
  font-family: Georgia, serif;
  font-size: clamp(2.75rem, 7vw, 6.25rem);
  font-weight: 500;
  letter-spacing: -.045em;
  line-height: .98;
}
.landing-hero p { max-width: 31rem; color: #f1f4ef; font-size: clamp(1rem, 2vw, 1.2rem); }
.landing-actions { justify-content: center; gap: .7rem 1.2rem; }
.landing-actions a { color: #fff; padding-block: .65rem; }
.landing-actions a:not(.landing-primary):hover { text-decoration: underline; }
.landing-actions .landing-primary { background: #f0e6d2; color: #1b3026; }
.landing-actions .landing-primary:hover { background: #fff6e4; }
.landing :is(a, button):focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
.landing .content { background: #f7f7f2; padding-block: clamp(2rem, 5vw, 4rem); scroll-margin-top: 5rem; }
.landing .content > :is(h2, p) { text-align: center; }
.landing .content .cards { width: min(100%, 76rem); margin-inline: auto; }
</style>
