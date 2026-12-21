export interface NavigationItem {
  id: "explorer" | "journal" | "map" | "planner";
  label: string;
  to: string;
  icon: string;
}

export type NavigationId = NavigationItem["id"];
