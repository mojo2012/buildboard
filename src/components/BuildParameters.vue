<template>
  <div class="build-parameters">
    <div v-if="error" class="params-error">{{ error }}</div>
    <div v-if="!isLoaded" class="params-muted">Loading parameters...</div>

    <template v-else>
      <!-- Inputs the running pipeline is waiting for -->
      <section v-for="input in pendingInputs" :key="input.id" class="pending-input">
        <h4>{{ input.message }}</h4>
        <ParameterForm
          v-if="input.parameters.length"
          :model-value="inputValues[input.id] ?? {}"
          @update:model-value="updateInputValues(input.id, $event)"
          :parameters="input.parameters"
          :disabled="busyInputId === input.id" />
        <div class="input-actions">
          <button type="button" class="btn btn-primary" :disabled="busyInputId !== null" @click="submitInput(input)">
            {{ input.proceedText }}
          </button>
          <button type="button" class="btn" :disabled="busyInputId !== null" @click="confirmAbort(input)">Abort</button>
        </div>
      </section>

      <!-- Waiting for input, but Jenkins can't list the inputs: answer them in Jenkins -->
      <section v-if="showInputFallback" class="pending-input">
        <h4>This build is waiting for input</h4>
        <p class="params-muted">
          Buildboard can't show the input form: Jenkins needs the
          <a href="https://plugins.jenkins.io/pipeline-rest-api/" target="_blank" rel="noopener">Pipeline: REST API</a>
          plugin for that.
        </p>
        <div class="input-actions">
          <a class="btn btn-primary" :href="jenkinsInputUrl" target="_blank" rel="noopener">Answer in Jenkins</a>
        </div>
      </section>

      <!-- Values the build was started with -->
      <section v-if="buildParameters.length" class="params-section">
        <h4>Build parameters</h4>
        <dl class="params-list">
          <template v-for="param in buildParameters" :key="param.name">
            <dt>{{ param.name }}</dt>
            <dd>{{ formatValue(param) }}</dd>
          </template>
        </dl>
      </section>

      <!-- Values entered in input steps are not available via the Jenkins API -->
      <section v-if="usedInputSteps && !pendingInputs.length && !showInputFallback" class="params-section">
        <h4>Input</h4>
        <p v-if="description" class="input-description">{{ description }}</p>
        <p v-else class="params-muted">
          This build asked for input. Jenkins doesn't store the entered values in a way the API can provide;
          the pipeline can record them in the build description to show them here.
        </p>
      </section>

      <p v-if="!pendingInputs.length && !buildParameters.length && !usedInputSteps" class="params-muted">
        This build has no parameters.
      </p>
    </template>
  </div>
</template>

<script lang="ts" src="./BuildParameters.ts"></script>

<style scoped src="./BuildParameters.css"></style>
