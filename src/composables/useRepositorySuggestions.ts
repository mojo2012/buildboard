import { ref } from 'vue';
import { IS_PLUGIN } from '#app/config/runtime.ts';
import { itemTree, walkItems } from '#app/composables/useItemTree.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';

/**
 * Repository and server URLs from existing projects, loaded once and cached
 * for the session. In plugin mode one plugin-endpoint request; dev/standalone
 * (where that endpoint does not exist) and old plugins fall back to reading
 * up to 50 config.xml files, also only once.
 */
const suggestions = ref<string[]>([]);
const servers = ref<string[]>([]);
const loading = ref(false);
let loaded = false;

export function useRepositorySuggestions() {
  if (!loaded && !loading.value) {
    loading.value = true;
    const jenkins = useJenkinsApi();
    const found = new Set<string>();
    const foundServers = new Set<string>();
    const loadFromConfigs = async () => {
      const names: string[] = [];
      walkItems(itemTree.value, (candidate) => {
        if (candidate.type === 'multibranch') names.push(candidate.fullName);
      });
      await Promise.all(names.slice(0, 50).map(async (name) => {
        try {
          const config = await jenkins.getItemConfig(name);
          for (const match of config.matchAll(/<(?:remote|repository)>([^<]+)</g)) {
            const url = match[1].trim();
            if (/^(https?:\/\/|git@|ssh:\/\/)/.test(url)) found.add(url);
          }
          for (const match of config.matchAll(/<serverUrl>([^<]+)</g)) foundServers.add(match[1].trim());
        } catch { /* suggestions are best effort */ }
      }));
    };
    // The plugin endpoint only exists in plugin mode; calling it in dev/standalone
    // would only produce a 403 in the console, so use the fallback there directly.
    (IS_PLUGIN
      ? jenkins.getRepositorySuggestions()
        .then((data) => {
          data.repositories.forEach((url) => found.add(url));
          data.servers.forEach((url) => foundServers.add(url));
        })
        .catch(loadFromConfigs)
      : loadFromConfigs()
    ).finally(() => {
      suggestions.value = [...found].sort();
      servers.value = [...foundServers].sort();
      loading.value = false;
      loaded = true;
    });
  }
  return { suggestions, servers, loading };
}
