<template>
  <div class="branch-toolbar">
    <Toolbar :actions="actions" />
    <div v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</div>

    <form v-if="showStartForm" class="start-form" @submit.prevent="start">
      <ParameterForm v-model="valuesModel" :parameters="parameters" :disabled="isStarting" />
      <div class="start-actions">
        <button type="submit" class="btn btn-primary" :disabled="isStarting">{{ isStarting ? 'Starting...' : 'Start build' }}</button>
        <button type="button" class="btn" :disabled="isStarting" @click="cancelStart">Cancel</button>
      </div>
    </form>
  </div>
</template>

<script lang="ts" src="./BranchToolbar.ts"></script>

<style scoped src="./BranchToolbar.css"></style>
