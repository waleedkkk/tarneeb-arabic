export class TrainingSimulationCancelledError extends Error {
  constructor() {
    super("Training simulation was cancelled");
    this.name = "TrainingSimulationCancelledError";
  }
}
