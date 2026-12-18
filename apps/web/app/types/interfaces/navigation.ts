export interface NavigationItem {
  id: "explorer" | "journal" | "map";
  label: string;
  to: string;
  icon: string;
}

export type NavigationId = NavigationItem["id"];
