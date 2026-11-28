import React from "react";
import { error as TauriError } from "@tauri-apps/plugin-log";
import { Code, Space, Stack, Text, Title } from "@mantine/core";
import * as Sentry from "@sentry/react";
import i18n from "../i18n";

type ViewErrorKey =
  | "errors.views.game"
  | "errors.views.settings"
  | "errors.views.replays"
  | "errors.views.about"
  | "errors.views.recentGames"
  | "errors.views.leaderboards";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Translation key of the view-specific message, resolved when the error screen renders. */
  fallbackMessageKey?: ViewErrorKey;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  // The error screen reads translations directly, so re-render it when the language
  // changes (eg. the saved language is applied after the screen was already shown).
  private handleLanguageChanged = () => {
    if (this.state.hasError) {
      this.forceUpdate();
    }
  };

  componentDidMount() {
    i18n.on("languageChanged", this.handleLanguageChanged);
  }

  componentWillUnmount() {
    i18n.off("languageChanged", this.handleLanguageChanged);
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
    TauriError(error.toString());
    // Report error to sentry
    // TODO: Improve this to send also warnings.log file together with this error
    Sentry.captureException(error);
  }

  render() {
    if (this.state.hasError) {
      // Uses the i18n instance directly (not hooks/context) so the error screen
      // still renders even if something in the React tree is broken.
      return (
        <Stack align="center" justify="center" style={{ minHeight: "100vh" }}>
          <Title order={2}>{i18n.t("errors.title")}</Title>
          <Text>{i18n.t(this.props.fallbackMessageKey ?? "errors.defaultMessage")}</Text>
          {i18n.t("errors.reportOnDiscord")}
          <div>
            <Text size="sm">
              {i18n.t("errors.warningsLogHint")}
              <br />
              <Code>C:\Users\Username\Documents\My Games\Company of Heroes 3\warnings.log</Code>
            </Text>
            <Space h="md" />
            <Text size="sm">
              {i18n.t("errors.appLogsHint")}
              <br />
              <Code>C:\Users\Username\AppData\Roaming\com.coh3stats.desktop\logs</Code>
            </Text>
          </div>
        </Stack>
      );
    }

    return this.props.children;
  }
}

export const GameErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.game">{children}</ErrorBoundary>
);

export const SettingsErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.settings">{children}</ErrorBoundary>
);

export const ReplaysErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.replays">{children}</ErrorBoundary>
);

export const AboutErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.about">{children}</ErrorBoundary>
);

export const RecentGamesErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.recentGames">{children}</ErrorBoundary>
);

export const LeaderboardsErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ErrorBoundary fallbackMessageKey="errors.views.leaderboards">{children}</ErrorBoundary>
);

export { ErrorBoundary };
