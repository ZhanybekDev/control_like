<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import { Heart, Moon, Sun } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { useColorMode } from '@/composables/useColorMode'

const { mode, toggle } = useColorMode()

const navItems = [
  { to: '/', label: 'Home' },
  { to: '/accounts', label: 'Accounts' },
  { to: '/check', label: 'Check' },
  { to: '/about', label: 'About' },
]
</script>

<template>
  <div class="min-h-screen bg-background text-foreground">
    <header
      class="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-md"
    >
      <div class="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <RouterLink to="/" class="flex items-center gap-2 font-semibold tracking-tight">
          <span
            class="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          >
            <Heart class="size-4" />
          </span>
          Control Like
        </RouterLink>

        <nav class="flex items-center gap-1">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            v-slot="{ href, navigate, isActive }"
            :to="item.to"
            custom
          >
            <Button
              :variant="isActive ? 'secondary' : 'ghost'"
              size="sm"
              as="a"
              :href="href"
              @click="navigate"
            >
              {{ item.label }}
            </Button>
          </RouterLink>

          <Button
            variant="ghost"
            size="icon-sm"
            class="ml-1"
            aria-label="Toggle theme"
            @click="toggle"
          >
            <Moon v-if="mode === 'light'" />
            <Sun v-else />
          </Button>
        </nav>
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 py-8">
      <RouterView />
    </main>
  </div>
</template>
