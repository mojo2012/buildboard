/** Actions on a build that take a while; cancel, terminate and kill stop the build, each harder */
export type BuildAction = "cancel" | "terminate" | "kill" | "delete";
