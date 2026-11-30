import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import { emailLabel } from "@/lib/email-label";
import { currentEmailBrand } from "@/lib/email-brand";

const DISCLAIMER =
  "This email does not provide medical advice. Final eligibility is determined by our partner medical providers.";

/**
 * Shared email frame. The brand (name, colour, contact address) is the donor
 * site the email is sent for — set by sendEmailResult({ site }) — or the
 * inbox itself for sign-in and invitation emails.
 */
export function EmailLayout({ preview, children }: { preview: string; children: React.ReactNode }) {
  const label = emailLabel();
  const brand = currentEmailBrand();
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: "#F5F5F2",
          fontFamily: "Helvetica, Arial, sans-serif",
          color: "#222222",
        }}
      >
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "32px 24px" }}>
          {label && (
            <Text
              style={{
                margin: "0 0 16px",
                padding: "8px 12px",
                background: "#fff3cd",
                border: "1px solid #e0b100",
                borderRadius: 8,
                color: "#6b4e00",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {label} — sent by a preview copy, not the live system.
            </Text>
          )}
          <Text
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: brand.color,
              textAlign: "center",
              borderBottom: `3px solid ${brand.color}`,
              paddingBottom: 14,
            }}
          >
            {brand.name}
          </Text>
          <Section
            style={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #E2E2DC",
              borderRadius: 12,
              padding: 24,
            }}
          >
            {children}
          </Section>
          <Hr style={{ borderColor: "#E2E2DC", margin: "24px 0" }} />
          <Text style={{ fontSize: 12, color: "#666666" }}>
            {brand.name}
            {brand.contactEmail ? ` · ${brand.contactEmail}` : ""}
            {brand.donorFacing && (
              <>
                <br />
                {DISCLAIMER}
              </>
            )}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

/** Button style in the current brand colour (read while the email renders). */
export const button = {
  get backgroundColor() {
    return currentEmailBrand().color;
  },
  color: "#FFFFFF",
  borderRadius: 10,
  padding: "14px 28px",
  fontWeight: 700,
  fontFamily: "Helvetica, Arial, sans-serif",
  fontSize: 15,
  textDecoration: "none",
  display: "inline-block",
};
