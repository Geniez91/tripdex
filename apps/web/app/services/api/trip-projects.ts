import type { TripdexApi } from "~/types/interfaces/api";
import type { ITripProject, ITripProjectInput } from "~/types/interfaces/trip-projects";
import type { ITripProjectActivity, ITripProjectActivityInput } from "~/types/interfaces/trip-project-activities";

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

export function getTripProjectActivities(api: TripdexApi, id: string, signal?: AbortSignal) {
  return api.get<ITripProjectActivity[]>(`${projectsPath}/${encodeURIComponent(id)}/activities`, { signal });
}

export function saveTripProjectActivity(api: TripdexApi, projectId: string, input: ITripProjectActivityInput, id?: string) {
  const path = `${projectsPath}/${encodeURIComponent(projectId)}/activities`;
  return id
    ? api.get<ITripProjectActivity[]>(`${path}/${encodeURIComponent(id)}`, { method: "PATCH", body: { ...input } })
    : api.post<ITripProjectActivity[]>(path, { body: { ...input } });
}

export function deleteTripProjectActivity(api: TripdexApi, projectId: string, id: string) {
  return api.delete<ITripProjectActivity[]>(`${projectsPath}/${encodeURIComponent(projectId)}/activities/${encodeURIComponent(id)}`);
}
