<script setup lang="ts">
import { companyName } from '~~/shared/branding'
import { formatNaira } from '~/utils/roles'

definePageMeta({ layout: 'public' })

const { data, error } = await useFetch('/api/projects')
</script>

<template>
  <div class="[&_:is(a,button)]:focus-visible:outline-2 [&_:is(a,button)]:focus-visible:outline-offset-4">
    <main>
      <section class="grid min-h-[clamp(32rem,72svh,48rem)] content-center justify-items-center gap-5 bg-[#23352d] bg-[image:linear-gradient(180deg,#101b18ba_0%,#101b1899_45%,#101b18d9_100%),url('/hall-7-architecture.jpg')] bg-cover bg-center bg-no-repeat px-5 py-12 text-center text-white">
        <h1 class="max-w-[13ch] font-[Georgia,serif] text-[clamp(2.75rem,7vw,6.25rem)] leading-[.98] font-medium tracking-[-.045em]">Find your next property</h1>
        <p class="max-w-lg text-[clamp(1rem,2vw,1.2rem)] text-[#f1f4ef]">Explore {{ companyName }} developments and connect with an investment advisor.</p>
        <div class="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 [&>a]:py-2.5">
          <a href="#projects" class="button bg-[#f0e6d2]! text-[#1b3026]! hover:bg-[#fff6e4]!">Browse properties</a>
          <NuxtLink to="/interest" class="text-white">Make an enquiry</NuxtLink>
          <NuxtLink to="/interest?type=inspection" class="text-white">Book an inspection</NuxtLink>
        </div>
      </section>
      <section id="projects" class="content scroll-mt-20 bg-[#f7f7f2] py-[clamp(2rem,5vw,4rem)]! [&>h2]:text-center [&>p]:text-center">
        <h2>Available projects</h2>
        <p v-if="error">The project catalogue is temporarily unavailable.</p>
        <p v-else-if="!data?.projects.length">There are no active projects at the moment.</p>
        <div v-else class="cards mx-auto w-full max-w-[76rem]">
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
