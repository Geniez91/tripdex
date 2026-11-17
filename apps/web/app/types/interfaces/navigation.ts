export interface NavigationItem {
  id: "explorer" | "journal" | "map" | "dex" | "lists" | "profile";
  label: string;
  to: string;
  icon: string;
}

export type NavigationId = NavigationItem["id"];
