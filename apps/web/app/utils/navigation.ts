import type {
  NavigationItem,
  NavigationId,
} from "~/types/interfaces/navigation";

export type { NavigationId } from "~/types/interfaces/navigation";

export const navigationItems: readonly NavigationItem[] = [
  { id: "explorer", label: "Explorer", to: "/", icon: "mdi-earth" },
  {
    id: "journal",
    label: "Journal",
    to: "/journal",
    icon: "mdi-notebook-outline",
  },
  { id: "map", label: "Ma carte", to: "/map", icon: "mdi-map-outline" },
  { id: "profile", label: "Profil", to: "/profile", icon: "mdi-account-circle-outline" },
];

export function activeNavigation(path: string): NavigationId | null {
  const within = (base: string) => path === base || path.startsWith(`${base}/`);
  if (path === "/") return "explorer";
  if (within("/journal") || within("/trips")) return "journal";
  if (within("/map") || within("/profile/map") || within("/dex")) return "map";
  if (within("/profile") || within("/lists")) return "profile";
  return null;
}
