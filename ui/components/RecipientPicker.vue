<script setup lang="ts">
// The chats of a device, with a search box. v-model holds the ids of the selected ones.
import { computed, ref } from 'vue'
import type { Recipient } from '../utils/share'

const props = defineProps<{ chats: Recipient[] }>()
const selected = defineModel<string[]>({ required: true })

const query = ref('')
const found = computed(() => props.chats.filter((c) => c.name.toLowerCase().includes(query.value.trim().toLowerCase())))
</script>

<template>
  <div>
    <label class="search">
      Search chats
      <input v-model="query" type="search" />
    </label>
    <p class="count">{{ selected.length }} selected</p>
    <ul>
      <li v-for="chat in found" :key="chat.id">
        <label>
          <input v-model="selected" type="checkbox" :value="chat.id" />
          <span class="name">{{ chat.name }}</span>
          <span class="badge">{{ chat.isGroup ? 'Group' : 'User' }}</span>
        </label>
      </li>
    </ul>
    <p v-if="!found.length">No chats found.</p>
  </div>
</template>

<style scoped>
.search { display: grid; gap: 0.3rem; margin-top: 0.9rem; }
.search input { padding: 0.55rem 0.7rem; background: #14141c; color: inherit; border: 1px solid #2a2a36; border-radius: 8px; }
.count { color: #9a9ab0; font-size: 0.85rem; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; max-height: 50vh; overflow-y: auto; }
li label { display: flex; gap: 0.7rem; align-items: center; padding: 0.55rem 0.8rem; background: #1a1a23; border: 1px solid #2a2a36; border-radius: 8px; }
.name { flex: 1; overflow-wrap: anywhere; }
.badge { color: #9a9ab0; font-size: 0.8rem; }
</style>
