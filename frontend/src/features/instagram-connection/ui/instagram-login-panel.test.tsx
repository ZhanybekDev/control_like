import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { LoginEvent } from "@/entities/instagram";
import { InstagramLoginPanel } from "./instagram-login-panel";

// jsdom ships no EventSource, so the panel gets a controllable stand-in.
class FakeEventSource {
  static last: FakeEventSource | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  url: string;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.last = this;
  }

  close() {
    this.closed = true;
  }

  emit(event: LoginEvent) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(event) }));
  }
}

function stubEnvironment(startResponse?: Response) {
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        startResponse ??
        new Response(JSON.stringify({ attemptId: "login-1" }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

const event = (over: Partial<LoginEvent>): LoginEvent => ({
  attemptId: "login-1",
  step: "credentials",
  state: "running",
  ...over,
});

async function startLogin() {
  await userEvent.click(screen.getByRole("button", { name: /Войти/ }));
  await waitFor(() => expect(FakeEventSource.last).not.toBeNull());
  return FakeEventSource.last as FakeEventSource;
}

describe("InstagramLoginPanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    FakeEventSource.last = null;
  });

  it("should_render_the_checklist_once_an_attempt_starts", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);

    expect(screen.queryByText("Шифрую пароль")).not.toBeInTheDocument();
    await startLogin();
    expect(screen.getByText("Шифрую пароль")).toBeInTheDocument();
  });

  it("should_mark_steps_as_they_arrive", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    const source = await startLogin();

    source.emit(event({ step: "credentials", state: "done" }));
    source.emit(event({ step: "device", state: "running" }));

    await waitFor(() => expect(screen.getByText("Получаю ключ шифрования")).toBeInTheDocument());
  });

  it("should_show_the_username_and_close_the_stream_on_success", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    const source = await startLogin();

    source.emit(
      event({
        step: "verify",
        state: "done",
        message: "ssi.gp.bot",
        terminal: true,
      }),
    );

    expect(await screen.findByText(/ssi\.gp\.bot/)).toBeInTheDocument();
    // Nest completes a finished stream and the browser would otherwise
    // reconnect forever.
    expect(source.closed).toBe(true);
  });

  it("should_show_the_failure_and_close_the_stream", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    const source = await startLogin();

    source.emit(
      event({
        step: "authenticate",
        state: "failed",
        message: "Неверный пароль",
        reason: "bad_password",
        terminal: true,
      }),
    );

    expect(await screen.findByText(/Неверный пароль/)).toBeInTheDocument();
    expect(source.closed).toBe(true);
  });

  it("should_point_a_checkpoint_failure_at_the_manual_tab", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    const source = await startLogin();

    source.emit(
      event({
        step: "authenticate",
        state: "failed",
        message: "Instagram требует подтверждения входа. Подтвердите вход в приложении Instagram",
        reason: "checkpoint",
        terminal: true,
      }),
    );

    expect(await screen.findByText(/Вкладка «Вручную» рядом/)).toBeInTheDocument();
  });

  it("should_ignore_events_from_another_attempt", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    const source = await startLogin();

    // A replay from an earlier attempt must not render as the current one.
    source.emit(
      event({
        attemptId: "login-0",
        step: "verify",
        state: "failed",
        message: "Старая ошибка",
        terminal: true,
      }),
    );

    await waitFor(() => expect(screen.queryByText(/Старая ошибка/)).not.toBeInTheDocument());
    expect(source.closed).toBe(false);
  });

  it("should_surface_a_refused_start", async () => {
    stubEnvironment(
      new Response(JSON.stringify({ message: "Вход в Instagram уже выполняется" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    renderWithProviders(<InstagramLoginPanel />);

    await userEvent.click(screen.getByRole("button", { name: /Войти/ }));

    expect(await screen.findByText(/уже выполняется/)).toBeInTheDocument();
  });

  it("should_adopt_an_attempt_that_was_already_running_when_it_mounted", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);

    // Subscribed on mount, without anyone pressing «Войти» in this tab.
    await waitFor(() => expect(FakeEventSource.last).not.toBeNull());
    const source = FakeEventSource.last as FakeEventSource;

    source.emit(event({ attemptId: "login-7", step: "device", state: "done" }));

    expect(await screen.findByText("Получаю ключ шифрования")).toBeInTheDocument();

    // Having adopted login-7, it must then ignore a different attempt.
    source.emit(
      event({
        attemptId: "login-8",
        step: "verify",
        state: "failed",
        message: "Чужая ошибка",
        terminal: true,
      }),
    );
    await waitFor(() => expect(screen.queryByText(/Чужая ошибка/)).not.toBeInTheDocument());
  });

  it("should_close_quietly_when_no_attempt_has_ever_run", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);

    await waitFor(() => expect(FakeEventSource.last).not.toBeNull());
    const source = FakeEventSource.last as FakeEventSource;

    // The server completes an empty stream immediately; the browser reports
    // that as an error and would reconnect forever if we treated it as one.
    source.onerror?.();

    expect(source.closed).toBe(true);
    expect(screen.queryByText(/Соединение с сервером прервалось/)).not.toBeInTheDocument();
  });

  it("should_report_a_dropped_connection_once_events_have_arrived", async () => {
    stubEnvironment();
    renderWithProviders(<InstagramLoginPanel />);
    await waitFor(() => expect(FakeEventSource.last).not.toBeNull());
    const source = FakeEventSource.last as FakeEventSource;

    source.emit(event({ step: "device", state: "running" }));
    source.onerror?.();

    expect(await screen.findByText(/Соединение с сервером прервалось/)).toBeInTheDocument();
  });
});
