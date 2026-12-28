export const UNREACHABLE_MESSAGE = "Can't reach the server. Check your connection and try again.";

const FAILED_MESSAGE = "Something went wrong. Try again.";

export function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return FAILED_MESSAGE;
}

export function actionErrorMessage(error: unknown) {
  if (error instanceof TypeError) {
    return UNREACHABLE_MESSAGE;
  }
  return FAILED_MESSAGE;
}
