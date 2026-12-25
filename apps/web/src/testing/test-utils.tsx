import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

import { Notifications } from "@/components/ui/notifications";
import { createQueryClient } from "@/lib/react-query";

export function renderWithQueryClient(ui: ReactElement) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      {ui}
      <Notifications />
    </QueryClientProvider>,
  );
}
