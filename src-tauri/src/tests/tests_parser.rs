use crate::parse_log_file::{
    parse_log_file_reverse, GameState, GameType, PlayerData, TeamData, TeamSide,
};

// ============================================================================
// UNIT TESTS - Testing individual helper functions
// ============================================================================
// Note: These tests require the helper functions in parse_log_file.rs to be
// made pub(crate) instead of private. The functions that need to be exposed are:
// - determine_game_state
// - determine_game_type
// - get_team_data
// - get_ai_count

// ============================================================================
// Game State Determination Tests
// ============================================================================

#[test]
fn test_determine_game_state_closed() {
    // When game is not running, state should always be Closed
    assert_eq!(
        crate::parse_log_file::determine_game_state(false, false, false, false),
        GameState::Closed
    );
    assert_eq!(
        crate::parse_log_file::determine_game_state(false, true, true, true),
        GameState::Closed
    );
}

#[test]
fn test_determine_game_state_menu() {
    // When game is running and ended, should be Menu
    assert_eq!(
        crate::parse_log_file::determine_game_state(true, true, false, false),
        GameState::Menu
    );
    // When game is running but not loading, should be Menu
    assert_eq!(
        crate::parse_log_file::determine_game_state(true, false, false, false),
        GameState::Menu
    );
}

#[test]
fn test_determine_game_state_in_game() {
    // When game is running, loading, and started, should be InGame
    assert_eq!(
        crate::parse_log_file::determine_game_state(true, false, true, true),
        GameState::InGame
    );
}

#[test]
fn test_determine_game_state_loading() {
    // When game is running, loading, but not started, should be Loading
    assert_eq!(
        crate::parse_log_file::determine_game_state(true, false, true, false),
        GameState::Loading
    );
}

// ============================================================================
// Game Type Determination Tests
// ============================================================================

#[test]
fn test_determine_game_type_classic() {
    // Classic game: all human players, Axis vs Allies
    let left = TeamData {
        players: vec![PlayerData {
            ai: false,
            faction: "germans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Axis,
    };
    let right = TeamData {
        players: vec![PlayerData {
            ai: false,
            faction: "americans".to_string(),
            relic_id: "456".to_string(),
            name: "Player2".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Allies,
    };
    assert_eq!(
        crate::parse_log_file::determine_game_type(&left, &right),
        GameType::Classic
    );
}

#[test]
fn test_determine_game_type_ai() {
    // AI game: human vs AI
    let left = TeamData {
        players: vec![PlayerData {
            ai: false,
            faction: "germans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Axis,
    };
    let right = TeamData {
        players: vec![PlayerData {
            ai: true,
            faction: "americans".to_string(),
            relic_id: "-1".to_string(),
            name: "AI".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Allies,
    };
    assert_eq!(
        crate::parse_log_file::determine_game_type(&left, &right),
        GameType::AI
    );
}

#[test]
fn test_determine_game_type_custom_mixed_teams() {
    // Custom game: mixed team sides
    let left = TeamData {
        players: vec![],
        side: TeamSide::Mixed,
    };
    let right = TeamData {
        players: vec![],
        side: TeamSide::Mixed,
    };
    assert_eq!(
        crate::parse_log_file::determine_game_type(&left, &right),
        GameType::Custom
    );
}

// ============================================================================
// INTEGRATION TESTS - Testing full log file parsing
// ============================================================================

// Enhanced test coverage for log file parsing functionality

/// Enhanced comprehensive test for parsing warnings-1.log
/// This test verifies:
/// - Basic game metadata (state, type, duration, map, win condition, timestamp)
/// - Player information (steam ID, profile ID)
/// - Team composition and sides (Axis vs Allies)
/// - Individual player data (AI status, factions, relic IDs, positions)
/// - Faction distribution validation
/// - Player count verification (4v4 match)
/// - Specific known player names from the log file
#[test]
fn test_parse_log_file_reverse_file_1() {
    let result = parse_log_file_reverse("./test_assets/warnings-1.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::Classic);
    assert_eq!(result.duration, 2217);
    assert_eq!(result.map, "winter_line_8p_mkii");
    assert_eq!(result.win_condition, "VictoryPoint");
    assert_eq!(result.timestamp, "12:26:42.682");

    // Player information
    // No profile ID in this log, so the local player can't be found by relic ID
    assert_eq!(result.player_name, "");
    assert_eq!(result.player_steam_id, "76561198023526153");
    assert_eq!(result.player_profile_id, "");
    // This log predates patch 3.0.6, so it has no language line the parser reads.
    assert_eq!(result.language_code, "");

    // Team composition. Wolfsindis is on log team index 0, which the game shows on the
    // left, so the left team is the Axis one here.
    assert_eq!(result.left.side, TeamSide::Axis);
    assert_eq!(result.right.side, TeamSide::Allies);

    // Verify team sizes (8 players total in 4v4)
    assert_eq!(result.left.players.len(), 4);
    assert_eq!(result.right.players.len(), 4);

    // Verify specific player data for the main player (Wolfsindis)
    let wolfsindis_player = result
        .left
        .players
        .iter()
        .find(|p| p.name == "Wolfsindis")
        .expect("Should find Wolfsindis in left team");

    assert_eq!(wolfsindis_player.ai, false);
    assert_eq!(wolfsindis_player.faction, "germans");
    assert_eq!(wolfsindis_player.relic_id, "3264");
    assert_eq!(wolfsindis_player.position, 0);
    assert_eq!(wolfsindis_player.steam_id, "");
    assert_eq!(wolfsindis_player.rank, -1);

    // Verify all players are human (no AI)
    for player in &result.left.players {
        assert_eq!(
            player.ai, false,
            "Left team player {} should not be AI",
            player.name
        );
    }
    for player in &result.right.players {
        assert_eq!(
            player.ai, false,
            "Right team player {} should not be AI",
            player.name
        );
    }

    // Verify faction distribution on left team (Axis)
    let left_factions: Vec<&str> = result
        .left
        .players
        .iter()
        .map(|p| p.faction.as_str())
        .collect();
    assert!(left_factions.contains(&"germans"));
    assert!(left_factions.contains(&"afrika_korps"));

    // Verify faction distribution on right team (Allies)
    let right_factions: Vec<&str> = result
        .right
        .players
        .iter()
        .map(|p| p.faction.as_str())
        .collect();
    assert!(right_factions.contains(&"americans"));
    assert!(right_factions.contains(&"british_africa"));

    // Verify all players have valid relic IDs (non-empty for human players)
    for player in &result.left.players {
        assert!(
            !player.relic_id.is_empty(),
            "Player {} should have a relic ID",
            player.name
        );
    }
    for player in &result.right.players {
        assert!(
            !player.relic_id.is_empty(),
            "Player {} should have a relic ID",
            player.name
        );
    }

    // Verify specific known players from the log
    let expected_left_players = vec![
        "Wolfsindis",
        "Le mérovingien",
        "BLITZKRIEG BOB",
        "joker95174",
    ];
    let expected_right_players = vec!["Treiben", "McLovin", "既定之天命", "蹦嚓蹦嚓蹦嚓"];

    let left_names: Vec<&str> = result
        .left
        .players
        .iter()
        .map(|p| p.name.as_str())
        .collect();
    let right_names: Vec<&str> = result
        .right
        .players
        .iter()
        .map(|p| p.name.as_str())
        .collect();

    for expected_name in expected_left_players {
        assert!(
            left_names.contains(&expected_name),
            "Left team should contain player {}",
            expected_name
        );
    }

    for expected_name in expected_right_players {
        assert!(
            right_names.contains(&expected_name),
            "Right team should contain player {}",
            expected_name
        );
    }
}

/// Enhanced comprehensive test for parsing warnings-2.log
/// This test verifies:
/// - 1v1 match parsing (Classic game type)
/// - Basic game metadata validation
/// - Player data for both human players
/// - Team composition (Axis vs Allies)
/// - Specific player verification
#[test]
fn test_parse_log_file_reverse_file_2() {
    let result = parse_log_file_reverse("./test_assets/warnings-2.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::Classic);
    assert_eq!(result.duration, 1330);
    assert_eq!(result.map, "rural_town_2p_mkii");
    assert_eq!(result.win_condition, "VictoryPoint");
    assert_eq!(result.timestamp, "20:10:32.152");

    // Player information
    // No profile ID in this log, so the local player can't be found by relic ID
    assert_eq!(result.player_name, "");
    assert_eq!(result.player_steam_id, "76561198005864560");
    assert_eq!(result.player_profile_id, "");
    // This log predates patch 3.0.6, so it has no language line the parser reads.
    assert_eq!(result.language_code, "");

    // Team composition (1v1 match). Imperial Dane is on log team index 0, which the game
    // shows on the left.
    assert_eq!(result.left.side, TeamSide::Axis);
    assert_eq!(result.right.side, TeamSide::Allies);
    assert_eq!(result.left.players.len(), 1);
    assert_eq!(result.right.players.len(), 1);

    // Verify left team player (Axis)
    let left_player = &result.left.players[0];
    assert_eq!(left_player.ai, false);
    assert_eq!(left_player.faction, "germans");
    assert_eq!(left_player.relic_id, "1968");
    assert_eq!(left_player.name, "Imperial Dane");
    assert_eq!(left_player.position, 0);
    assert_eq!(left_player.steam_id, "");
    assert_eq!(left_player.rank, -1);

    // Verify right team player (Allies) - this is the main player
    let right_player = &result.right.players[0];
    assert_eq!(right_player.ai, false);
    assert_eq!(right_player.faction, "british_africa");
    assert_eq!(right_player.relic_id, "16432");
    assert_eq!(right_player.name, "UMirinBrah?");
    assert_eq!(right_player.position, 1);
    assert_eq!(right_player.steam_id, "");
    assert_eq!(right_player.rank, -1);

    // Verify all players are human
    for player in &result.left.players {
        assert_eq!(
            player.ai, false,
            "Left team player {} should not be AI",
            player.name
        );
    }
    for player in &result.right.players {
        assert_eq!(
            player.ai, false,
            "Right team player {} should not be AI",
            player.name
        );
    }

    // Verify faction assignment is correct for team sides
    assert!(result.left.players.iter().any(|p| p.faction == "germans"));
    assert!(result
        .right
        .players
        .iter()
        .any(|p| p.faction == "british_africa"));
}

/// Enhanced comprehensive test for parsing warnings-3.log
/// This test verifies:
/// - AI vs Human match parsing (AI game type)
/// - Custom win condition (ccm_annihilation)
/// - AI player detection and validation
/// - Human vs AI team composition
/// - Zero duration handling (incomplete game)
#[test]
fn test_parse_log_file_reverse_file_3() {
    let result = parse_log_file_reverse("./test_assets/warnings-3.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::AI);
    assert_eq!(result.duration, 0); // Game didn't complete
    assert_eq!(result.map, "desert_village_2p_mkiii");
    assert_eq!(result.win_condition, "ccm_annihilation");
    assert_eq!(result.timestamp, "19:41:10.348");

    // Player information
    // No profile ID in this log, so the local player can't be found by relic ID
    assert_eq!(result.player_name, "");
    assert_eq!(result.player_steam_id, "76561198005864560");
    assert_eq!(result.player_profile_id, "");
    // This log predates patch 3.0.6, so it has no language line the parser reads.
    assert_eq!(result.language_code, "");

    // Team composition (Human vs AI). The human is on log team index 0, which the game
    // shows on the left; the AI is on index 1 and so lands on the right.
    assert_eq!(result.left.side, TeamSide::Allies);
    assert_eq!(result.right.side, TeamSide::Axis);
    assert_eq!(result.left.players.len(), 1);
    assert_eq!(result.right.players.len(), 1);

    // Verify left team player (Human - Allies)
    let left_player = &result.left.players[0];
    assert_eq!(left_player.ai, false);
    assert_eq!(left_player.faction, "americans");
    assert_eq!(left_player.relic_id, "16432");
    assert_eq!(left_player.name, "UMirinBrah?");
    assert_eq!(left_player.position, 0);
    assert_eq!(left_player.steam_id, "");
    assert_eq!(left_player.rank, -1);

    // Verify right team player (AI - Axis)
    let right_player = &result.right.players[0];
    assert_eq!(right_player.ai, true);
    assert_eq!(right_player.faction, "germans");
    assert_eq!(right_player.relic_id, "-1");
    assert_eq!(right_player.name, "IA normale");
    assert_eq!(right_player.position, 1);
    assert_eq!(right_player.steam_id, "");
    assert_eq!(right_player.rank, -1);

    // Verify AI vs Human composition
    assert_eq!(result.left.players.iter().filter(|p| p.ai).count(), 0);
    assert_eq!(result.right.players.iter().filter(|p| p.ai).count(), 1);
    assert_eq!(result.left.players.iter().filter(|p| !p.ai).count(), 1);
    assert_eq!(result.right.players.iter().filter(|p| !p.ai).count(), 0);

    // Verify AI player has expected characteristics
    let ai_player = result.right.players.iter().find(|p| p.ai).unwrap();
    assert_eq!(ai_player.relic_id, "-1");
    assert!(ai_player.name.contains("IA") || ai_player.name.contains("CPU"));
}

/// Enhanced comprehensive test for parsing warnings-4v4-allfactions.log
/// This test verifies:
/// - 4v4 match parsing with all faction types
/// - Classic game type validation
/// - All human players (no AI)
/// - Faction diversity within teams
/// - Specific player data validation
/// - Team balance verification
#[test]
fn test_team_composition() {
    let result = parse_log_file_reverse("./test_assets/warnings-4v4-allfactions.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::Classic);
    assert_eq!(result.duration, 867);
    assert_eq!(result.map, "winter_line_8p_mkii");
    assert_eq!(result.win_condition, "VictoryPoint");
    assert_eq!(result.timestamp, "12:04:08.599");

    // Player information
    // No profile ID in this log, so the local player can't be found by relic ID
    assert_eq!(result.player_name, "");
    assert_eq!(result.player_steam_id, "76561198034318060");
    assert_eq!(result.player_profile_id, "");
    // This log predates patch 3.0.6, so it has no language line the parser reads.
    assert_eq!(result.language_code, "");

    // Team composition (4v4 match). pagep is on log team index 1, which the game shows on
    // the right, so the right team is the Axis one here.
    assert_eq!(result.left.side, TeamSide::Allies);
    assert_eq!(result.right.side, TeamSide::Axis);
    assert_eq!(result.left.players.len(), 4);
    assert_eq!(result.right.players.len(), 4);

    // Verify all players are human (no AI)
    for player in &result.left.players {
        assert_eq!(
            player.ai, false,
            "Left team player {} should not be AI",
            player.name
        );
        assert!(
            !player.relic_id.is_empty(),
            "Player {} should have a relic ID",
            player.name
        );
    }
    for player in &result.right.players {
        assert_eq!(
            player.ai, false,
            "Right team player {} should not be AI",
            player.name
        );
        assert!(
            !player.relic_id.is_empty(),
            "Player {} should have a relic ID",
            player.name
        );
    }

    // Verify faction distribution on left team (Allies)
    let left_factions: Vec<&str> = result
        .left
        .players
        .iter()
        .map(|p| p.faction.as_str())
        .collect();
    assert!(left_factions.contains(&"americans"));
    assert!(left_factions.contains(&"british_africa"));

    // Verify faction distribution on right team (Axis)
    let right_factions: Vec<&str> = result
        .right
        .players
        .iter()
        .map(|p| p.faction.as_str())
        .collect();
    assert!(right_factions.contains(&"germans"));
    assert!(right_factions.contains(&"afrika_korps"));

    // Verify specific known players from the log
    let expected_left_players = vec!["老肉片", "Saving Ryan", "hhh3350", "Smiley"];
    let expected_right_players = vec!["Brothers in Trenches", "pagep", "白yu黑", "K21"];

    let left_names: Vec<&str> = result
        .left
        .players
        .iter()
        .map(|p| p.name.as_str())
        .collect();
    let right_names: Vec<&str> = result
        .right
        .players
        .iter()
        .map(|p| p.name.as_str())
        .collect();

    for expected_name in expected_left_players {
        assert!(
            left_names.contains(&expected_name),
            "Left team should contain player {}",
            expected_name
        );
    }

    for expected_name in expected_right_players {
        assert!(
            right_names.contains(&expected_name),
            "Right team should contain player {}",
            expected_name
        );
    }

    // Verify the main player (pagep) is in the right team
    let pagep_player = result
        .right
        .players
        .iter()
        .find(|p| p.name == "pagep")
        .expect("Should find pagep in right team");

    assert_eq!(pagep_player.ai, false);
    assert_eq!(pagep_player.faction, "germans");
    assert_eq!(pagep_player.relic_id, "228");
    assert_eq!(pagep_player.position, 3);
}

/// Enhanced comprehensive test for parsing warnings-2v1-mixed.log
/// This test verifies:
/// - Campaign/custom scenario parsing
/// - Mixed team composition (human + AI on same team)
/// - Custom game type validation
/// - AI and human player differentiation
/// - Campaign faction handling
/// - Profile ID extraction
/// - Zero duration handling (incomplete game)
#[test]
fn test_team_composition_mixed_team() {
    let result = parse_log_file_reverse("./test_assets/warnings-2v1-mixed.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::Custom);
    assert_eq!(result.duration, 0); // Campaign/custom game didn't complete
    assert_eq!(result.map, "italy_base");
    assert_eq!(result.win_condition, "no_win_condition");
    assert_eq!(result.timestamp, "22:25:05.887");

    // Player information
    assert_eq!(result.player_name, "Baskervilles Blackdog");
    assert_eq!(result.player_steam_id, "76561198122738366");
    assert_eq!(result.player_profile_id, "399635");
    // This log predates patch 3.0.6, so it has no language line the parser reads.
    assert_eq!(result.language_code, "");

    // Team composition (Mixed teams with AI and humans)
    assert_eq!(result.left.side, TeamSide::Mixed);
    assert_eq!(result.right.side, TeamSide::Mixed);
    // The human and its AI teammate are on log team index 0, which the game shows on the
    // left; the lone opposing AI is on index 1 and so lands on the right.
    assert_eq!(result.left.players.len(), 2);
    assert_eq!(result.right.players.len(), 1);

    // Verify left team players (Human + AI), in the game's own slot order
    assert_eq!(
        result.left.players[0],
        PlayerData {
            ai: false,
            faction: "americans_campaign".to_string(),
            relic_id: "399635".to_string(),
            name: "Baskervilles Blackdog".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        }
    );

    assert_eq!(
        result.left.players[1],
        PlayerData {
            ai: true,
            faction: "americans_campaign".to_string(),
            relic_id: "-1".to_string(),
            name: "CPU - 보통".to_string(),
            position: 2,
            steam_id: "".to_string(),
            rank: -1,
        }
    );

    // Verify right team player (AI)
    assert_eq!(
        result.right.players[0],
        PlayerData {
            ai: true,
            faction: "germans_campaign".to_string(),
            relic_id: "-1".to_string(),
            name: "CPU - 보통".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        }
    );

    // Verify AI vs Human distribution
    let total_ai = result.left.players.iter().filter(|p| p.ai).count()
        + result.right.players.iter().filter(|p| p.ai).count();
    let total_human = result.left.players.iter().filter(|p| !p.ai).count()
        + result.right.players.iter().filter(|p| !p.ai).count();

    assert_eq!(total_ai, 2);
    assert_eq!(total_human, 1);

    // Verify AI players have expected characteristics
    for team in [&result.left, &result.right] {
        for player in &team.players {
            if player.ai {
                assert_eq!(player.relic_id, "-1");
                assert!(player.name.contains("CPU") || player.name.contains("보통"));
                assert!(player.faction.contains("campaign"));
            } else {
                assert_ne!(player.relic_id, "-1");
                assert!(!player.name.contains("CPU"));
            }
        }
    }

    // Verify campaign factions are used
    let all_factions: Vec<&str> = result
        .left
        .players
        .iter()
        .chain(result.right.players.iter())
        .map(|p| p.faction.as_str())
        .collect();

    assert!(all_factions.iter().all(|f| f.contains("campaign")));
    assert!(all_factions.contains(&"americans_campaign"));
    assert!(all_factions.contains(&"germans_campaign"));
}

// ============================================================================
// MORE UNIT TESTS - Team Side Detection and AI Count
// ============================================================================

#[test]
fn test_get_team_data_axis() {
    // Team with only Axis factions
    let players = vec![
        PlayerData {
            ai: false,
            faction: "germans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        },
        PlayerData {
            ai: false,
            faction: "afrika_korps".to_string(),
            relic_id: "456".to_string(),
            name: "Player2".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        },
    ];
    let team = crate::parse_log_file::get_team_data(players);
    assert_eq!(team.side, TeamSide::Axis);
    assert_eq!(team.players.len(), 2);
}

#[test]
fn test_get_team_data_allies() {
    // Team with only Allied factions
    let players = vec![
        PlayerData {
            ai: false,
            faction: "americans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        },
        PlayerData {
            ai: false,
            faction: "british_africa".to_string(),
            relic_id: "456".to_string(),
            name: "Player2".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        },
    ];
    let team = crate::parse_log_file::get_team_data(players);
    assert_eq!(team.side, TeamSide::Allies);
    assert_eq!(team.players.len(), 2);
}

#[test]
fn test_get_team_data_mixed() {
    // Team with both Axis and Allied factions
    let players = vec![
        PlayerData {
            ai: false,
            faction: "germans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        },
        PlayerData {
            ai: false,
            faction: "americans".to_string(),
            relic_id: "456".to_string(),
            name: "Player2".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        },
    ];
    let team = crate::parse_log_file::get_team_data(players);
    assert_eq!(team.side, TeamSide::Mixed);
    assert_eq!(team.players.len(), 2);
}

#[test]
fn test_get_team_data_empty() {
    // Empty team should be Mixed
    let players = vec![];
    let team = crate::parse_log_file::get_team_data(players);
    assert_eq!(team.side, TeamSide::Mixed);
    assert_eq!(team.players.len(), 0);
}

#[test]
fn test_get_ai_count_no_ai() {
    // Team with no AI players
    let team = TeamData {
        players: vec![
            PlayerData {
                ai: false,
                faction: "germans".to_string(),
                relic_id: "123".to_string(),
                name: "Player1".to_string(),
                position: 0,
                steam_id: "".to_string(),
                rank: -1,
            },
            PlayerData {
                ai: false,
                faction: "afrika_korps".to_string(),
                relic_id: "456".to_string(),
                name: "Player2".to_string(),
                position: 1,
                steam_id: "".to_string(),
                rank: -1,
            },
        ],
        side: TeamSide::Axis,
    };
    assert_eq!(crate::parse_log_file::get_ai_count(&team), 0);
}

#[test]
fn test_get_ai_count_all_ai() {
    // Team with all AI players
    let team = TeamData {
        players: vec![
            PlayerData {
                ai: true,
                faction: "germans".to_string(),
                relic_id: "-1".to_string(),
                name: "AI1".to_string(),
                position: 0,
                steam_id: "".to_string(),
                rank: -1,
            },
            PlayerData {
                ai: true,
                faction: "afrika_korps".to_string(),
                relic_id: "-1".to_string(),
                name: "AI2".to_string(),
                position: 1,
                steam_id: "".to_string(),
                rank: -1,
            },
        ],
        side: TeamSide::Axis,
    };
    assert_eq!(crate::parse_log_file::get_ai_count(&team), 2);
}

#[test]
fn test_get_ai_count_mixed() {
    // Team with mixed AI and human players
    let team = TeamData {
        players: vec![
            PlayerData {
                ai: true,
                faction: "germans".to_string(),
                relic_id: "-1".to_string(),
                name: "AI1".to_string(),
                position: 0,
                steam_id: "".to_string(),
                rank: -1,
            },
            PlayerData {
                ai: false,
                faction: "afrika_korps".to_string(),
                relic_id: "456".to_string(),
                name: "Player1".to_string(),
                position: 1,
                steam_id: "".to_string(),
                rank: -1,
            },
            PlayerData {
                ai: true,
                faction: "germans".to_string(),
                relic_id: "-1".to_string(),
                name: "AI2".to_string(),
                position: 2,
                steam_id: "".to_string(),
                rank: -1,
            },
        ],
        side: TeamSide::Axis,
    };
    assert_eq!(crate::parse_log_file::get_ai_count(&team), 2);
}

#[test]
fn test_get_ai_count_empty_team() {
    // Empty team should have 0 AI
    let team = TeamData {
        players: vec![],
        side: TeamSide::Mixed,
    };
    assert_eq!(crate::parse_log_file::get_ai_count(&team), 0);
}

// ============================================================================
// Edge Case Tests
// ============================================================================

#[test]
fn test_parse_nonexistent_file() {
    // Parsing a non-existent file should return default/empty data without panicking
    let result = crate::parse_log_file::parse_log_file_reverse("./nonexistent.log".to_string());
    assert_eq!(result.game_state, GameState::Closed);
    assert_eq!(result.game_type, GameType::Custom);
    assert_eq!(result.duration, 0);
    assert_eq!(result.map, "");
    assert_eq!(result.win_condition, "");
    assert_eq!(result.left.players.len(), 0);
    assert_eq!(result.right.players.len(), 0);
}

#[test]
fn test_empty_teams_game_type() {
    // Empty teams should result in Custom game type
    let left = TeamData {
        players: vec![],
        side: TeamSide::Mixed,
    };
    let right = TeamData {
        players: vec![],
        side: TeamSide::Mixed,
    };
    assert_eq!(crate::parse_log_file::get_ai_count(&left), 0);
    assert_eq!(crate::parse_log_file::get_ai_count(&right), 0);
    assert_eq!(
        crate::parse_log_file::determine_game_type(&left, &right),
        GameType::Custom
    );
}

#[test]
fn test_determine_game_type_custom_same_side() {
    // Custom game: both teams on same side
    let left = TeamData {
        players: vec![PlayerData {
            ai: false,
            faction: "germans".to_string(),
            relic_id: "123".to_string(),
            name: "Player1".to_string(),
            position: 0,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Axis,
    };
    let right = TeamData {
        players: vec![PlayerData {
            ai: false,
            faction: "afrika_korps".to_string(),
            relic_id: "456".to_string(),
            name: "Player2".to_string(),
            position: 1,
            steam_id: "".to_string(),
            rank: -1,
        }],
        side: TeamSide::Axis,
    };
    assert_eq!(
        crate::parse_log_file::determine_game_type(&left, &right),
        GameType::Custom
    );
}

/// Test for parsing warnings-patch3-0-6.log, a log from game version 3.0.6.53199.
/// The log holds a finished 3v3 on Gothic Line, with the game still open in the menu.
/// The log has no line with the local player's name, so the player name comes from the
/// match player whose relic ID is the local profile ID.
#[test]
fn test_parse_log_file_patch_3_0_6() {
    let result = parse_log_file_reverse("./test_assets/warnings-patch3-0-6.log".to_string());

    // Basic game information
    assert_eq!(result.game_state, GameState::Menu);
    assert_eq!(result.game_type, GameType::Classic);
    assert_eq!(result.duration, 2175);
    assert_eq!(result.map, "gothic_line_8p");
    assert_eq!(result.win_condition, "VictoryPoint");

    // Player information
    assert_eq!(result.player_name, "pagep");
    assert_eq!(result.player_steam_id, "76561198034318060");
    assert_eq!(result.player_profile_id, "228");
    assert_eq!(result.language_code, "en");

    // pagep is on log team index 0, which the game shows on the left
    assert_eq!(result.left.side, TeamSide::Allies);
    assert_eq!(result.right.side, TeamSide::Axis);

    let player = |relic_id: &str, name: &str, faction: &str, position: u8| PlayerData {
        ai: false,
        faction: faction.to_string(),
        relic_id: relic_id.to_string(),
        name: name.to_string(),
        position,
        steam_id: "".to_string(),
        rank: -1,
    };

    assert_eq!(
        result.left.players,
        vec![
            player("910186", "FAN", "british_africa", 0),
            player("228", "pagep", "british_africa", 2),
            player("1408524", "GIRTH PRO MAX", "british_africa", 4),
        ]
    );
    assert_eq!(
        result.right.players,
        vec![
            player("144748", "NARKOPIK!!", "afrika_korps", 1),
            player("46098", "rrrr4201", "germans", 3),
            player("855982", "JustiniantheSuperUltraHyperGreat", "germans", 5),
        ]
    );
}
