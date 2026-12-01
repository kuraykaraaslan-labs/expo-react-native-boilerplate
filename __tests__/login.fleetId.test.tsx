import Constants from "expo-constants";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { toast } from "sonner-native";
import LoginScreen from "@/app/(auth)/login";
import { signInWithFleetId } from "@/libs/fleetIdSession";
import { useAuthStore } from "@/stores/authStore";
import { TENANT_ID } from "./fixtures";
import { fail, mockRoute, signIn } from "./_helpers";

// The screen's own chrome (language/theme switchers, safe area) is not under test: render the card's content and footer only.
jest.mock("@/components/auth/AuthShell", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    AuthShell: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children, footer),
  };
});
jest.mock("@fortawesome/react-native-fontawesome", () => ({ FontAwesomeIcon: () => null }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock("@/libs/fleetIdSession", () => ({ signInWithFleetId: jest.fn() }));
jest.mock("@/libs/logger", () => ({ __esModule: true, default: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() } }));
jest.mock("sonner-native", () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn(), warning: jest.fn() } }));

const config = (Constants as unknown as { expoConfig: { extra: Record<string, unknown> } }).expoConfig;
const setFlag = (enabled: boolean) => {
  config.extra = enabled ? { auth: { fleetId: { enabled: true } } } : {};
};

// The first render of a describe loads kui-native and the screen's tree; on a slow disk that alone can pass Jest's 5 s default.
jest.setTimeout(60_000);

let providerCalls: ReturnType<typeof mockRoute>;

beforeEach(async () => {
  await signIn(TENANT_ID);
  useAuthStore.setState({ isAuthenticated: false, user: null });
  providerCalls = mockRoute("get", "/auth/sso", { providers: [] });
  (signInWithFleetId as jest.Mock).mockReset();
  (toast.error as jest.Mock).mockReset();
});

afterEach(() => setFlag(false));

function expectTodaysForm() {
  expect(screen.getByTestId("auth-login-email")).toBeOnTheScreen();
  expect(screen.getByTestId("auth-login-password")).toBeOnTheScreen();
  expect(screen.getByTestId("auth-login-submit")).toBeOnTheScreen();
  expect(screen.getByTestId("auth-login-forgot")).toBeOnTheScreen();
  expect(screen.getByTestId("auth-login-register")).toBeOnTheScreen();
}

describe("login screen with Fleet ID off (the default)", () => {
  it("makes no Fleet ID request and renders today's screen", async () => {
    const statusCalls = mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: true, localSignIn: false });
    await render(<LoginScreen />);
    await waitFor(() => expect(providerCalls).toHaveLength(1));

    expect(statusCalls).toHaveLength(0);
    expect(screen.queryByTestId("auth-fleet-id")).toBeNull();
    expectTodaysForm();
  });
});

describe("login screen with Fleet ID on", () => {
  beforeEach(() => setFlag(true));

  it("shows the button above the password form when the server offers device sign-in", async () => {
    mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: true, localSignIn: true });
    await render(<LoginScreen />);

    expect(await screen.findByTestId("auth-fleet-id")).toBeOnTheScreen();
    expectTodaysForm();
  });

  it("keeps today's screen when the server does not offer device sign-in", async () => {
    const statusCalls = mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: false, localSignIn: false });
    await render(<LoginScreen />);
    await waitFor(() => expect(statusCalls).toHaveLength(1));

    expect(screen.queryByTestId("auth-fleet-id")).toBeNull();
    expectTodaysForm();
  });

  it("keeps today's screen when the status call fails", async () => {
    const statusCalls = mockRoute("get", "/auth/fleet-id/status", () => fail(404, { message: "Not found" }));
    await render(<LoginScreen />);
    await waitFor(() => expect(statusCalls).toHaveLength(1));

    expect(screen.queryByTestId("auth-fleet-id")).toBeNull();
    expectTodaysForm();
  });

  it("localSignIn=false: only Fleet ID and the reason; no password form, registration or reset", async () => {
    mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: true, localSignIn: false });
    await render(<LoginScreen />);

    expect(await screen.findByTestId("auth-fleet-id")).toBeOnTheScreen();
    expect(screen.getByText(/FLEET_ID_ONLY|Fleet ID account/)).toBeOnTheScreen();
    expect(screen.queryByTestId("auth-login-email")).toBeNull();
    expect(screen.queryByTestId("auth-login-password")).toBeNull();
    expect(screen.queryByTestId("auth-login-submit")).toBeNull();
    expect(screen.queryByTestId("auth-login-forgot")).toBeNull();
    expect(screen.queryByTestId("auth-login-register")).toBeNull();
  });

  it.each([
    ["not-member", /FLEET_ID_NOT_MEMBER|not a member/],
    ["denied", /FLEET_ID_DENIED|declined/],
    ["unavailable", /FLEET_ID_UNAVAILABLE|not available/],
    ["state-mismatch", /SSO_STATE_MISMATCH|could not be verified/],
  ])("tells the user when the flow ends %s", async (outcome, message) => {
    mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: true, localSignIn: true });
    (signInWithFleetId as jest.Mock).mockResolvedValue(outcome);
    await render(<LoginScreen />);

    await fireEvent.press(await screen.findByTestId("auth-fleet-id"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(message)));
  });

  it("says nothing when the user closes the browser", async () => {
    mockRoute("get", "/auth/fleet-id/status", { deviceSignIn: true, localSignIn: true });
    (signInWithFleetId as jest.Mock).mockResolvedValue("cancelled");
    await render(<LoginScreen />);

    await fireEvent.press(await screen.findByTestId("auth-fleet-id"));

    await waitFor(() => expect(signInWithFleetId).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });
});
