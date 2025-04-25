import { JenkinsApi } from "jenkins.api";

// Usage example
async function example() {
  const jenkins = new JenkinsApi({
    username: "admin",
    apiToken: "b2.GP.eXZ3Y26kFJWCAUt!Ht!R",
    baseUrl: "https://jenkins.dev-07.efriends.energy:8943/",
  });

  // Get all items with hierarchical structure
  const allItems = await jenkins.getAllItems();
  console.log("All items:", allItems);

  // Get a specific item by path
  const item = await jenkins.getItemByPath("folder1/folder2/my-pipeline");
  console.log("Specific item:", item);

  // Get builds for a job
  if (
    item &&
    (item.type === "workflow-job" ||
      item.type === "freestyle-project" ||
      item.type === "pipeline")
  ) {
    const builds = await jenkins.getBuilds("folder1/folder2/my-pipeline", 5);
    console.log("Recent builds:", builds);
  }

  // Get a flat list of all items
  const flatItems = await jenkins.getAllItemsFlat();
  console.log("Flat list of items:", flatItems);

  // Get hierarchy as a tree for visualization
  const tree = await jenkins.getHierarchyTree();
  console.log("Hierarchy tree:", tree);
}

example();
