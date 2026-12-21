export interface ITripProjectInput {
  title: string;
  destinationLabel: string | null;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  countryIds: string[];
}

export interface ITripProject extends ITripProjectInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}
