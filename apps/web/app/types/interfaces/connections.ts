export type TProfileVisibility = "PRIVATE" | "FRIENDS" | "PUBLIC";
export type TConnectionAction = "accept" | "remove" | "block" | "unblock";
export interface IRelationships {
  incoming: string[];
  outgoing: string[];
  friends: string[];
}
