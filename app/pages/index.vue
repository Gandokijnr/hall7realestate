<script setup lang="ts">
import { companyName } from '~~/shared/branding'
import { formatNaira } from '~/utils/roles'

const { data, error } = await useFetch('/api/projects')
</script>

<template>
  <header class="public-header">
    <NuxtLink to="/" class="brand">{{ companyName }}</NuxtLink>
    <nav aria-label="Account" class="actions">
      <NuxtLink to="/login">Sign in</NuxtLink>
      <NuxtLink to="/register" class="button">Register</NuxtLink>
    </nav>
  </header>
  <main>
    <section class="hero">
      <p class="eyebrow">Real estate · Ibadan, Nigeria</p>
      <h1>Find your next property</h1>
      <p>Explore {{ companyName }} developments, connect with an investment advisor, and manage your purchase in one place.</p>
      <div class="actions">
        <a href="#projects" class="button">Browse properties</a>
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
</template>
