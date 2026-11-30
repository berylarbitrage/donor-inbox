import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render } from "@react-email/components";

vi.mock("server-only", () => ({}));

const { withEmailBrand } = await import("@/lib/email-brand");
const { default: CoordinatorMessageEmail } = await import("@/emails/coordinator-message");
const { default: NextStepEmail } = await import("@/emails/next-step");
const { default: InviteEmail } = await import("@/emails/invite");

const sterling = {
  name: "Sterling Donors",
  contactEmail: "info@sterlingdonors.com",
  color: "#0f3d2e",
  donorFacing: true,
};

describe("emails carry the brand of the site they are sent for", () => {
  it("coordinator message as Sterling Donors", async () => {
    const html = await withEmailBrand(sterling, () =>
      render(
        createElement(CoordinatorMessageEmail, {
          subject: "Hello",
          body: "Hi Jane,\n\nThanks!",
          portalUrl: "https://sterlingdonors.com/portal",
        }),
      ),
    );
    expect(html).toContain("Sterling Donors");
    expect(html).toContain("info@sterlingdonors.com");
    expect(html).toContain("https://sterlingdonors.com/portal");
    expect(html).toContain("#0f3d2e");
    expect(html).not.toContain("Common Thread");
  });

  it("next-step email links to the donor site's own sign-in page", async () => {
    const html = await withEmailBrand(sterling, () =>
      render(
        createElement(NextStepEmail, {
          firstName: "Jane",
          registerUrl: "https://sterlingdonors.com/register?t=abc",
          loginUrl: "https://sterlingdonors.com/portal/login",
        }),
      ),
    );
    expect(html).toContain("https://sterlingdonors.com/register?t=abc");
    expect(html).toContain("https://sterlingdonors.com/portal/login");
  });

  it("team invitations use the inbox brand, without the donor disclaimer", async () => {
    const html = await render(
      createElement(InviteEmail, { url: "https://inbox.test/register?t=x" }),
    );
    expect(html).toContain("Donor Inbox");
    expect(html).not.toContain("medical advice");
  });
});
