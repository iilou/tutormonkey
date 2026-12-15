import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Profile } from "@/types/api";

import { AvatarEditor } from "../components/avatar-editor";
import { ProfileLink } from "../components/profile-link";

function serveProfile(profile: Profile) {
  server.use(http.get(`${API_URL}/profile`, () => HttpResponse.json(profile)));
}

test("profile link shows the username and goes to the profile page", async () => {
  serveProfile({ username: "ada", avatar_url: null });

  renderWithQueryClient(<ProfileLink />);

  const link = await screen.findByRole("link", { name: "Profile, ada" });
  expect(link).toHaveAttribute("href", "/profile");
  expect(link).toHaveTextContent("ada");
});

test("profile link falls back to Profile without a username", async () => {
  serveProfile({ username: null, avatar_url: null });

  renderWithQueryClient(<ProfileLink />);

  const link = await screen.findByRole("link", { name: "Profile" });
  expect(link).toHaveTextContent("Profile");
});

test("profile link shows the avatar picture", async () => {
  serveProfile({ username: "ada", avatar_url: "https://download.test/avatar" });

  const { container } = renderWithQueryClient(<ProfileLink />);

  await screen.findByRole("link", { name: "Profile, ada" });
  expect(container.querySelector("img")).toHaveAttribute("src", "https://download.test/avatar");
});

test("uploads a picture, then sets it as the avatar", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  let storedBytes = 0;
  let setBody: unknown = null;
  server.use(
    http.post(`${API_URL}/profile/avatar/uploads`, () =>
      HttpResponse.json(
        { upload_id: "upload-1", upload_url: "https://upload.test/avatar", headers: {} },
        { status: 201 },
      ),
    ),
    http.put("https://upload.test/avatar", async ({ request }) => {
      storedBytes = (await request.arrayBuffer()).byteLength;
      return new HttpResponse(null, { status: 200 });
    }),
    http.put(`${API_URL}/profile/avatar`, async ({ request }) => {
      setBody = await request.json();
      return HttpResponse.json({ username: "ada", avatar_url: "https://download.test/avatar" });
    }),
  );
  const { container } = renderWithQueryClient(<AvatarEditor />);
  await screen.findByRole("button", { name: "Upload picture" });

  const picture = new File(["png-bytes"], "me.png", { type: "image/png" });
  await userEvent.upload(screen.getByLabelText("Choose a profile picture"), picture);

  expect(await screen.findByRole("button", { name: "Remove" })).toBeInTheDocument();
  expect(container.querySelector("img")).toHaveAttribute("src", "https://download.test/avatar");
  expect(setBody).toEqual({ upload_id: "upload-1" });
  expect(storedBytes).toBe(9);
});

test("refuses a picture over 2 MB before uploading", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderWithQueryClient(<AvatarEditor />);
  await screen.findByRole("button", { name: "Upload picture" });

  const picture = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
  await userEvent.upload(screen.getByLabelText("Choose a profile picture"), picture);

  expect(await screen.findByRole("alert")).toHaveTextContent("Pictures can be at most 2 MB.");
});

test("removes the avatar", async () => {
  serveProfile({ username: "ada", avatar_url: "https://download.test/avatar" });
  server.use(
    http.delete(`${API_URL}/profile/avatar`, () => HttpResponse.json({ username: "ada", avatar_url: null })),
  );
  renderWithQueryClient(<AvatarEditor />);

  await userEvent.click(await screen.findByRole("button", { name: "Remove" }));

  expect(await screen.findByRole("button", { name: "Upload picture" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
});
