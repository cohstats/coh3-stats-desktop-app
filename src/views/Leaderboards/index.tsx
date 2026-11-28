import React, { useState, useEffect } from "react";
import {
  Box,
  Title,
  Text,
  Loader,
  Container,
  Group,
  Select,
  Space,
  Image,
  Anchor,
  Center,
} from "@mantine/core";
import { DataTable } from "mantine-datatable";
import { useTranslation } from "react-i18next";
import { open as openLink } from "@tauri-apps/plugin-shell";
import { getLeaderBoardData } from "../../utils/coh3-leaderboards-api";
import {
  leaderBoardType,
  platformType,
  raceType,
  LaddersDataArrayObject,
} from "../../coh3-types";
import { leaderboardRegions, LeaderboardRegionTypes, localizedGameTypes } from "../../coh3-data";
import RankIcon from "../../components/other/rank-icon";
import { coh3statsPlayerProfile } from "../../utils/external-routes";
import ErrorCard from "../../components/ErrorCard";
import events from "../../mixpanel/mixpanel";
import { getFactionName } from "../../utils/renameLabels";

const RECORD_PER_PAGE = 100;

const calculatePageNumber = (start: number, recordsPerPage: number): number => {
  return Math.floor(start / recordsPerPage) + 1;
};

const calculatePositionNumber = (page: number, recordsPerPage: number): number => {
  return (page - 1) * recordsPerPage + 1;
};

export const Leaderboards: React.FC = () => {
  const { t, i18n } = useTranslation("leaderboards");
  const formatNumber = (value: number | undefined) => value?.toLocaleString(i18n.language) ?? "";
  const [leaderBoardData, setLeaderBoardData] = useState<LaddersDataArrayObject[] | null>(null);
  const [loading, setLoading] = useState(true);
  // null = no error, "" = error without a message (a translated fallback is shown)
  const [error, setError] = useState<string | null>(null);
  const [totalRecords, setTotalRecords] = useState(0);

  // Filter states
  const [race, setRace] = useState<raceType>("american");
  const [type, setType] = useState<leaderBoardType>("1v1");
  const [platform, setPlatform] = useState<platformType>("steam");
  const [region, setRegion] = useState<LeaderboardRegionTypes | null>(null);
  const [start, setStart] = useState(1);

  // Track navigation to Leaderboards
  useEffect(() => {
    events.open_leaderboards();
  }, []);

  // Fetch leaderboard data
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        const data = await getLeaderBoardData(
          race,
          type,
          1,
          RECORD_PER_PAGE,
          start,
          platform,
          region,
        );

        // Process the data to combine stats with member info
        const processedData: LaddersDataArrayObject[] = data.leaderboardStats.map((stat) => {
          const statGroup = data.statGroups.find((sg) => sg.id === stat.statgroup_id);
          return {
            ...stat,
            change: 0,
            members: statGroup?.members || [],
          };
        });

        setLeaderBoardData(processedData);
        setTotalRecords(data.rankTotal || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "");
        console.error("Error fetching leaderboard data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [race, type, platform, region, start]);

  const onPageChange = (p: number) => {
    const startPositionNumber = calculatePositionNumber(p, RECORD_PER_PAGE);
    setStart(startPositionNumber);
  };

  const handleRegionChange = (value: string | null) => {
    if (value === "global") {
      setRegion(null);
    } else {
      setRegion(value as LeaderboardRegionTypes);
    }
    setStart(1); // Reset to first page when changing filters
  };

  const handlePlatformChange = (value: string | null) => {
    if (value) {
      setPlatform(value as platformType);
      setStart(1);
    }
  };

  const handleRaceChange = (value: string | null) => {
    if (value) {
      setRace(value as raceType);
      setStart(1);
    }
  };

  const handleTypeChange = (value: string | null) => {
    if (value) {
      setType(value as leaderBoardType);
      setStart(1);
    }
  };

  if (loading && !leaderBoardData) {
    return (
      <Box px="xl" pb="xl" pt="md">
        <Center maw={400} h={250} mx="auto">
          <Loader />
        </Center>
        <div style={{ height: 1000 }}></div>
      </Box>
    );
  }

  const localizedRace = getFactionName(race);
  const localizedType = localizedGameTypes[type];

  return (
    <Box p={"sm"} pb={"md"}>
      <Container size="lg" p={0}>
        <Container fluid pl={0} pr={0}>
          <Group justify="space-between">
            <Group gap={"sm"}>
              <Image src={`/factions/${race}.webp`} alt={localizedRace} w={40} h={40} />
              <Title order={2}>
                {localizedRace} - {localizedType}
              </Title>
            </Group>
            <Group justify="right">
              <Select
                label={t("filters.region")}
                style={{ width: 140 }}
                value={region || "global"}
                data={[
                  { value: "global", label: t("regions.global") },
                  ...Object.keys(leaderboardRegions).map((key) => ({
                    value: key,
                    label: t(`regions.${key as LeaderboardRegionTypes}`),
                  })),
                ]}
                allowDeselect={false}
                onChange={handleRegionChange}
              />
              <Select
                label={t("filters.platform")}
                style={{ width: 90 }}
                value={platform}
                allowDeselect={false}
                data={[
                  { value: "steam", label: "PC" },
                  { value: "xbox", label: "XBOX" },
                  { value: "psn", label: "PSN" },
                ]}
                onChange={handlePlatformChange}
              />
              <Select
                label={t("filters.faction")}
                style={{ width: 190 }}
                value={race}
                allowDeselect={false}
                data={[
                  { value: "american", label: getFactionName("american") },
                  { value: "german", label: getFactionName("german") },
                  { value: "dak", label: getFactionName("dak") },
                  { value: "british", label: getFactionName("british") },
                ]}
                onChange={handleRaceChange}
              />
              <Select
                label={t("filters.type")}
                style={{ width: 90 }}
                value={type}
                allowDeselect={false}
                data={[
                  { value: "1v1", label: "1 vs 1" },
                  { value: "2v2", label: "2 vs 2" },
                  { value: "3v3", label: "3 vs 3" },
                  { value: "4v4", label: "4 vs 4" },
                ]}
                onChange={handleTypeChange}
              />
            </Group>
          </Group>
        </Container>
        <Space h="md" />
        {error !== null ? (
          <ErrorCard title={t("error.title")} body={error || t("error.fallback")} />
        ) : (
          <DataTable
            withTableBorder={true}
            borderRadius="md"
            highlightOnHover
            striped
            verticalSpacing={4}
            fz="sm"
            minHeight={300}
            idAccessor="statgroup_id"
            records={leaderBoardData || []}
            page={calculatePageNumber(start, RECORD_PER_PAGE)}
            totalRecords={totalRecords}
            recordsPerPage={RECORD_PER_PAGE}
            onPageChange={onPageChange}
            fetching={loading}
            columns={[
              {
                accessor: "rank",
                title: t("columns.rank"),
                textAlign: "center",
                render: ({ rank, regionrank }) => {
                  return formatNumber(region ? regionrank : rank);
                },
              },
              {
                accessor: "rating",
                title: "ELO",
                textAlign: "center",
                render: ({ rating }) => formatNumber(rating),
              },
              {
                accessor: "tier",
                title: t("columns.tier"),
                textAlign: "center",
                render: ({ rank, rating, regionrank }) => {
                  return <RankIcon size={28} rank={region ? regionrank : rank} rating={rating} />;
                },
              },
              {
                accessor: "alias",
                title: t("columns.alias"),
                width: "100%",
                render: ({ members }) => {
                  return members.map((member: any) => {
                    const { alias, profile_id, country } = member;

                    return (
                      <Anchor
                        key={profile_id}
                        onClick={() => openLink(coh3statsPlayerProfile(profile_id))}
                      >
                        <Group gap="xs">
                          {country && (
                            <Image
                              src={`/flags/4x3/${country}.svg`}
                              alt={country}
                              w={18}
                              h={14}
                            />
                          )}
                          {alias}
                        </Group>
                      </Anchor>
                    );
                  });
                },
              },
              {
                accessor: "streak",
                title: t("columns.streak"),
                textAlign: "center",
                render: ({ streak }) => {
                  return streak > 0 ? (
                    <Text c="green">+{formatNumber(streak)}</Text>
                  ) : (
                    <Text c="red">{formatNumber(streak)}</Text>
                  );
                },
              },
              {
                accessor: "wins",
                title: t("columns.wins"),
                textAlign: "center",
                render: ({ wins }) => formatNumber(wins),
              },
              {
                accessor: "losses",
                title: t("columns.losses"),
                textAlign: "center",
                render: ({ losses }) => formatNumber(losses),
              },
              {
                accessor: "ratio",
                title: t("columns.ratio"),
                textAlign: "center",
                render: ({ wins, losses }) => {
                  return (wins / (wins + losses)).toLocaleString(i18n.language, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  });
                },
              },
              {
                accessor: "total",
                title: t("columns.total"),
                textAlign: "center",
                render: ({ wins, losses }) => {
                  return formatNumber(wins + losses);
                },
              },
            ]}
          />
        )}
      </Container>
    </Box>
  );
};
