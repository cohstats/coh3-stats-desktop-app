import { ActionIcon, Box, Button, Group, Paper, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconArrowRight, IconBulb, IconExternalLink } from "@tabler/icons-react";
import { open } from "@tauri-apps/plugin-shell";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  coh3statsTipsUrl,
  getIngameTips,
  getTipDurationSeconds,
  IngameTip,
} from "../../../utils/ingame-tips";
import classes from "./ingame-tip-card.module.css";

/**
 * One of the loading screen tips of the game, in the UI language. Switches to the next tip on
 * its own (the bar at the bottom counts down) or with the arrow button.
 * Renders nothing until the tips are loaded, or when there are none.
 */
export const IngameTipCard = () => {
  const { t, i18n } = useTranslation("game");
  const language = i18n.language;
  // The language is stored with the tips, so the old language's tips aren't shown while the
  // new ones load
  const [loaded, setLoaded] = useState<{ language: string; tips: IngameTip[] }>();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getIngameTips(language).then((tips) => {
      if (cancelled) return;
      setLoaded({ language, tips });
      setIndex(Math.floor(Math.random() * Math.max(tips.length, 1)));
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const tips = loaded?.language === language ? loaded.tips : [];
  if (tips.length === 0) return null;

  const tip = tips[index % tips.length];
  const next = () => setIndex((value) => (value + 1) % tips.length);

  return (
    <Paper
      withBorder
      radius="md"
      w="100%"
      maw={600}
      mt="md"
      style={{ overflow: "hidden", borderLeft: "4px solid var(--mantine-color-blue-6)" }}
      data-testid="ingame-tip-card"
    >
      <Box p="md">
        <Group wrap="nowrap" gap="sm">
          <ThemeIcon variant="light" color="blue" radius="xl" size={36} aria-hidden>
            <IconBulb size={22} stroke={1.75} />
          </ThemeIcon>
          <Text fw={700} size="lg" c="blue.4" style={{ flex: 1 }}>
            {t("tips.title")}
          </Text>
          <Button
            variant="light"
            color="gray"
            h={36}
            radius="xl"
            rightSection={<IconExternalLink size={16} />}
            onClick={() => open(coh3statsTipsUrl(language))}
            data-testid="ingame-tip-all"
          >
            {t("tips.allTips")}
          </Button>
          {tips.length > 1 && (
            <Tooltip label={t("tips.next")} withArrow>
              <ActionIcon
                variant="light"
                color="gray"
                size={36}
                radius="xl"
                aria-label={t("tips.next")}
                onClick={next}
                data-testid="ingame-tip-next"
              >
                <IconArrowRight size={22} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        <Text
          mt="sm"
          style={{ whiteSpace: "pre-line" }}
          aria-live="polite"
          aria-atomic="true"
          data-testid="ingame-tip-text"
        >
          {tip.text}
        </Text>
      </Box>
      {tips.length > 1 && (
        // New key per tip restarts the countdown, also after a click on "next"
        <div
          key={`${tip.id}-${index}`}
          className={classes.progress}
          style={{ animationDuration: `${getTipDurationSeconds(tip.text)}s` }}
          onAnimationEnd={next}
        />
      )}
    </Paper>
  );
};
