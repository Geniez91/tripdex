import type { TripdexApi } from "~/types/interfaces/api";
import type { ITripProject, ITripProjectInput } from "~/types/interfaces/trip-projects";

const projectsPath = "/me/trip-projects";

export function getTripProjects(api: TripdexApi, signal?: AbortSignal): Promise<ITripProject[]> {
  return api.get<ITripProject[]>(projectsPath, { signal });
}

export function getTripProject(api: TripdexApi, id: string, signal?: AbortSignal): Promise<ITripProject> {
  return api.get<ITripProject>(`${projectsPath}/${encodeURIComponent(id)}`, { signal });
}

export function createTripProject(api: TripdexApi, input: ITripProjectInput): Promise<ITripProject> {
  return api.post<ITripProject>(projectsPath, { body: { ...input } });
}

export function updateTripProject(api: TripdexApi, id: string, input: ITripProjectInput): Promise<ITripProject> {
  return api.get<ITripProject>(`${projectsPath}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { ...input },
  });
}

export function deleteTripProject(api: TripdexApi, id: string): Promise<void> {
  return api.delete<void>(`${projectsPath}/${encodeURIComponent(id)}`);
}
