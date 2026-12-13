import { ref } from 'vue';
import { itemTree, walkItems } from '#app/composables/useItemTree.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';

/** Repository URLs from existing projects, loaded once and cached for the session */
const suggestions = ref<string[]>([]);
const loading = ref(false);
let loaded = false;

export function useRepositorySuggestions() {
  if (!loaded && !loading.value) {
    loading.value = true;
    const jenkins = useJenkinsApi();
    const names: string[] = [];
    walkItems(itemTree.value, (candidate) => {
      if (candidate.type === 'multibranch') names.push(candidate.fullName);
    });
    const found = new Set<string>();
    // Fast path: the plugin endpoint. Fallback (standalone, old plugin): read configs.
    jenkins.getRepositorySuggestions()
      .then((urls) => { urls.forEach((url) => found.add(url)); })
      .catch(() => Promise.all(names.slice(0, 50).map(async (name) => {
      try {
        const config = await jenkins.getItemConfig(name);
        for (const match of config.matchAll(/<(?:remote|repository)>([^<]+)</g)) {
          const url = match[1].trim();
          if (/^(https?:\/\/|git@|ssh:\/\/)/.test(url)) found.add(url);
        }
      } catch { /* suggestions are best effort */ }
      })))
      .finally(() => {
      suggestions.value = [...found].sort();
      loading.value = false;
      loaded = true;
    });
  }
  return { suggestions, loading };
}
