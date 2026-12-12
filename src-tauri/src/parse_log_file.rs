use log::{error, info, warn};
use rev_lines::RawRevLines;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::sync::atomic::{AtomicBool, Ordering};

/// Set once a log file open error has been sent to Sentry, so the polling doesn't spam it.
static LOG_OPEN_ERROR_REPORTED: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum GameState {
    Closed,
    Menu,
    Loading,
    InGame,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum GameType {
    Classic,
    AI,
    Custom,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub enum TeamSide {
    Axis,
    Allies,
    Mixed,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PlayerData {
    pub ai: bool,
    pub faction: String,
    pub relic_id: String,
    pub name: String,
    pub position: u8,
    pub steam_id: String,
    pub rank: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TeamData {
    pub players: Vec<PlayerData>,
    pub side: TeamSide,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct LogFileData {
    pub game_state: GameState,
    pub game_type: GameType,
    pub timestamp: String,
    pub duration: u64,
    pub map: String,
    pub win_condition: String,
    pub left: TeamData,
    pub right: TeamData,
    pub player_name: String,
    pub player_steam_id: String,
    pub player_profile_id: String,
    pub language_code: String,
}

#[tauri::command]
pub fn parse_log_file_reverse(path: String) -> LogFileData {
    let mut full_game = false;
    let mut game_running = true;
    let mut game_loading = false;
    let mut game_started = false;
    let mut game_ended = false;
    let mut map = "".to_string();
    let mut win_condition = "".to_string();
    let mut timestamp = "".to_string();
    let mut game_duration: u64 = 0;
    // Buckets keyed by the log's own team index, not by screen position - the mapping to
    // left/right happens once, at the end of this function.
    let mut team_0: Vec<PlayerData> = Vec::new();
    let mut team_1: Vec<PlayerData> = Vec::new();
    let mut player_name = "".to_string();
    let mut player_steam_id = "".to_string();
    let mut player_profile_id = "".to_string();
    let mut language_code = "".to_string();

    // Read log file in reverse order line by line
    let log_file = match File::open(&path) {
        Ok(file) => file,
        Err(e) => {
            error!("Failed to open log file at '{}': {}", path, e);
            // This function is polled every few seconds, so report to Sentry at most once per
            // app run. A missing file/path (game not installed, wrong path set, ...) is a user
            // setup issue, not a bug, so it is not reported at all.
            if e.kind() != std::io::ErrorKind::NotFound
                && !LOG_OPEN_ERROR_REPORTED.swap(true, Ordering::Relaxed)
            {
                sentry::capture_message(
                    &format!("Log file open error: {} - {}", path, e),
                    sentry::Level::Error,
                );
            }
            // Return empty/default data if file can't be opened
            return LogFileData {
                game_state: GameState::Closed,
                game_type: GameType::Custom,
                timestamp: "".to_string(),
                duration: 0,
                map: "".to_string(),
                win_condition: "".to_string(),
                left: TeamData {
                    players: Vec::new(),
                    side: TeamSide::Mixed,
                },
                right: TeamData {
                    players: Vec::new(),
                    side: TeamSide::Mixed,
                },
                player_name: "".to_string(),
                player_steam_id: "".to_string(),
                player_profile_id: "".to_string(),
                language_code: "".to_string(),
            };
        }
    };
    let rev_lines = RawRevLines::new(log_file);

    for line in rev_lines {
        let line = match line {
            Ok(l) => l,
            Err(e) => {
                warn!("Failed to read line from log file: {}", e);
                continue; // Skip this line and continue parsing
            }
        };
        let line = String::from_utf8_lossy(&line);

        // Is the line when the game is being closed correctly
        if nom::bytes::complete::tag::<&str, &str, ()>("Application closed")(line.as_ref()).is_ok()
        {
            game_running = false;
            continue;
        }

        if let Ok((tail, parsed_timestamp)) = get_timestamped_line(line.as_ref()) {
            // Is the line where a game starts
            if is_game_start_line(tail) {
                timestamp = parsed_timestamp.to_string();
                continue;
            }

            // Is the line that logs the player steam id
            if let Ok((steam_id, _)) = get_game_player_steam_id(tail) {
                player_steam_id = steam_id.to_string();
                continue;
            }

            if let Ok((profile_id, _)) = get_game_player_profile_id(tail) {
                player_profile_id = profile_id.to_string();
                continue;
            }

            if let Ok((tail, param)) = get_param_line(tail) {
                if param == "GAME" {
                    if let Ok((tail, sub_param)) = get_game_sub_param(tail) {
                        if sub_param == "Scenario" {
                            if let Ok((parsed_map, _)) = get_map_name(tail) {
                                if !full_game {
                                    map = parsed_map.to_string();
                                    //println!("Map {}", map);
                                    full_game = true;
                                }
                            }
                        } else if sub_param == "Win Condition Name" && !full_game {
                            win_condition = tail.trim().to_string();
                            game_loading = true;
                            //println!("Win Condition {}", win_condition);
                        } else if sub_param == "Starting mission" && !full_game {
                            game_started = true;
                        } else if sub_param == "Human Player" && !full_game {
                            if let Ok((without_space, _)) = get_without_leading_space(tail) {
                                if let Ok((tail, position_str)) =
                                    nom::bytes::complete::take_until1::<&str, &str, ()>(" ")(
                                        without_space,
                                    )
                                {
                                    if let Ok((tail, _)) =
                                        nom::bytes::complete::tag::<&str, &str, ()>(" ")(tail)
                                    {
                                        if let Ok((faction, front)) =
                                            get_last_separated_by_space(tail)
                                        {
                                            if let Ok((side_str, front)) =
                                                get_last_separated_by_space(front)
                                            {
                                                if let Ok((relic_id, user_name)) =
                                                    get_last_separated_by_space(front)
                                                {
                                                    if let Ok(position) = position_str.parse::<u8>()
                                                    {
                                                        if let Ok(side) = side_str.parse::<u8>() {
                                                            let player_data = PlayerData {
                                                                ai: false,
                                                                position,
                                                                faction: faction.to_string(),
                                                                relic_id: relic_id.to_string(),
                                                                name: user_name.to_string(),
                                                                steam_id: "".to_string(),
                                                                rank: -1,
                                                            };
                                                            if side == 0 {
                                                                team_0.push(player_data);
                                                            } else {
                                                                team_1.push(player_data);
                                                            }
                                                            //println!("{}", position);
                                                            //println!("{}", faction);
                                                            //println!("{}", side);
                                                            //println!("{}", relic_id);
                                                            //println!("{}", user_name);
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else if sub_param == "AI Player" && !full_game {
                            if let Ok((without_space, _)) = get_without_leading_space(tail) {
                                if let Ok((tail, position_str)) =
                                    nom::bytes::complete::take_until1::<&str, &str, ()>(" ")(
                                        without_space,
                                    )
                                {
                                    if let Ok((tail, _)) =
                                        nom::bytes::complete::tag::<&str, &str, ()>(" ")(tail)
                                    {
                                        if let Ok((faction, front)) =
                                            get_last_separated_by_space(tail)
                                        {
                                            if let Ok((side_str, front)) =
                                                get_last_separated_by_space(front)
                                            {
                                                if let Ok((_, user_name)) =
                                                    get_last_separated_by_space(front)
                                                {
                                                    if let Ok(position) = position_str.parse::<u8>()
                                                    {
                                                        if let Ok(side) = side_str.parse::<u8>() {
                                                            let player_data = PlayerData {
                                                                ai: true,
                                                                position,
                                                                faction: faction.to_string(),
                                                                relic_id: "-1".to_string(),
                                                                name: user_name.to_string(),
                                                                steam_id: "".to_string(),
                                                                rank: -1,
                                                            };
                                                            // Same mapping as the human
                                                            // branch above - the log's team
                                                            // index means the same thing for
                                                            // AI, so an AI teammate must land
                                                            // in the same bucket as its human.
                                                            if side == 0 {
                                                                team_0.push(player_data);
                                                            } else {
                                                                team_1.push(player_data);
                                                            }
                                                            //println!("{}", position);
                                                            //println!("{}", faction);
                                                            //println!("{}", side);
                                                            //println!("{}", user_name);
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Is the line that logs the playing players name
                    } else if let Ok((steam_name, _)) = get_game_player_name(tail) {
                        player_name = steam_name.to_string();
                        break;

                        // Is the line that logs the games language
                    } else if let Ok((game_language, _)) = get_game_language(tail) {
                        language_code = game_language.to_string();
                    }
                } else if param == "MOD" {
                    if let Ok((duration_str, _)) = get_game_over(tail) {
                        if !full_game {
                            if let Ok(duration) = duration_str.parse::<u64>() {
                                game_duration = duration / 8;
                                //println!("Game Duration {}s", duration/8);
                            }
                            game_ended = true;
                        }
                    }
                }
            }
        }
    }

    let game_state = determine_game_state(game_running, game_ended, game_loading, game_started);

    // Reverse player order for each team because we read it from the end of the log
    team_0.reverse();
    team_1.reverse();

    let left_team = get_team_data(team_0);
    let right_team = get_team_data(team_1);

    // From patch 3.0.6 the log no longer has the "Current Steam name is [...]" line, so take
    // the name of the player in the match whose relic ID is the local profile ID.
    if player_name.is_empty() && !player_profile_id.is_empty() {
        if let Some(player) = left_team
            .players
            .iter()
            .chain(right_team.players.iter())
            .find(|p| !p.ai && p.relic_id == player_profile_id)
        {
            player_name = player.name.clone();
        }
    }

    info!(
        "Log file parsed: Found {} players. Left team {:?}, right team {:?}.",
        left_team.players.len() + right_team.players.len(),
        left_team.side,
        right_team.side
    );

    LogFileData {
        game_state,
        game_type: determine_game_type(&left_team, &right_team),
        timestamp,
        duration: game_duration,
        map,
        win_condition,
        left: left_team,
        right: right_team,
        player_name,
        player_steam_id,
        player_profile_id,
        language_code,
    }
}

pub(crate) fn determine_game_state(
    running: bool,
    ended: bool,
    loading: bool,
    started: bool,
) -> GameState {
    if !running {
        return GameState::Closed;
    } else if ended || !loading {
        return GameState::Menu;
    } else if started {
        return GameState::InGame;
    } else if loading {
        return GameState::Loading;
    }
    GameState::Menu
}

pub(crate) fn determine_game_type(left_team: &TeamData, right_team: &TeamData) -> GameType {
    let left_ai_count = get_ai_count(left_team);
    let right_ai_count = get_ai_count(right_team);
    if left_team.side != TeamSide::Mixed
        && right_team.side != TeamSide::Mixed
        && left_team.side != right_team.side
    {
        if (left_ai_count + right_ai_count) == 0 {
            return GameType::Classic;
        } else if (left_ai_count == 0 && right_ai_count == right_team.players.len())
            || (right_ai_count == 0 && left_ai_count == left_team.players.len())
        {
            return GameType::AI;
        }
    }
    GameType::Custom
}

pub(crate) fn get_ai_count(team: &TeamData) -> usize {
    let mut count: usize = 0;
    for player in &team.players {
        if player.ai {
            count += 1;
        }
    }
    count
}

pub(crate) fn get_team_data(players: Vec<PlayerData>) -> TeamData {
    let mut team_side = TeamSide::Mixed;
    let mut is_axis = false;
    let mut is_allies = false;

    for player in &players {
        if player.faction == "germans" || player.faction == "afrika_korps" {
            is_axis = true;
        } else if player.faction == "americans" || player.faction == "british_africa" {
            is_allies = true;
        }
    }

    if is_axis && is_allies {
        team_side = TeamSide::Mixed;
    } else if is_axis {
        team_side = TeamSide::Axis;
    } else if is_allies {
        team_side = TeamSide::Allies;
    }

    TeamData {
        players,
        side: team_side,
    }
}

// look for blocks like this:
// (I) [11:43:31.404] [000007332]:
// (E) [11:44:07.831] [000007332]:
// if searched tags are found
// take time code -> eg: 11:44:07.831
// and return remaining line
// if not stop with error as soon as tag cannot be found
fn get_timestamped_line(line: &str) -> nom::IResult<&str, &str> {
    let (tail, _) = nom::bytes::complete::take_until1("[")(line)?;
    let (tail, _) = nom::bytes::complete::tag("[")(tail)?;
    let (tail, time_code) = nom::bytes::complete::take_until1("]")(tail)?;
    let (tail, _) = nom::bytes::complete::tag("]")(tail)?;
    let (tail, _) = nom::bytes::complete::take_until1("]: ")(tail)?;
    let (tail, _) = nom::bytes::complete::tag("]: ")(tail)?;
    Ok((tail, time_code))
}

fn is_game_start_line(timestamped_tail: &str) -> bool {
    nom::bytes::complete::tag::<_, _, nom::error::Error<_>>("GameApp::SetState : new (Game)")(
        timestamped_tail,
    )
    .is_ok()
}

/*fn get_match_started_line(timestamped_tail: &str) -> nom::IResult<&str, ()> {
  let (tail, _) = nom::bytes::complete::tag("Match Started - [")(timestamped_tail)?;
  Ok((tail, ()))
}*/

fn get_param_line(timestamped_tail: &str) -> nom::IResult<&str, &str> {
    let (tail, param) = nom::bytes::complete::take_until1(" -- ")(timestamped_tail)?;
    let (tail, _) = nom::bytes::complete::tag(" -- ")(tail)?;
    Ok((tail, param))
}

fn get_game_sub_param(game_param_tail: &str) -> nom::IResult<&str, &str> {
    let (tail, sub_param) = nom::bytes::complete::take_until1(":")(game_param_tail)?;
    let (tail, _) = nom::bytes::complete::tag(":")(tail)?;
    Ok((tail, sub_param))
}

fn get_game_player_name(game_param_tail: &str) -> nom::IResult<&str, ()> {
    let (name_tail, _) = nom::bytes::complete::tag("Current Steam name is [")(game_param_tail)?;
    let (name, _) = get_till_last_tag(name_tail, "]")?;
    //let (_, name) = nom::bytes::complete::take_until1("]")(name_tail)?;
    Ok((name, ()))
}

fn get_game_language(game_param_tail: &str) -> nom::IResult<&str, ()> {
    // Before patch 3.0.6 the line had a "[Company of Heroes 3] " prefix, from 3.0.6 it doesn't.
    let tail = game_param_tail
        .strip_prefix("[Company of Heroes 3] ")
        .unwrap_or(game_param_tail);
    let (language_tail, _) = nom::bytes::complete::tag("set to language [")(tail)?;
    let (_, language) = nom::bytes::complete::take_until1("]")(language_tail)?;
    Ok((language, ()))
}

fn get_game_player_steam_id(timestamped_tail: &str) -> nom::IResult<&str, ()> {
    let (steam_id, _) = nom::bytes::complete::tag("Found profile: /steam/")(timestamped_tail)?;
    Ok((steam_id, ()))
}

fn get_game_player_profile_id(timestamped_tail: &str) -> nom::IResult<&str, ()> {
    let (profile_id, _) =
        nom::bytes::complete::tag("[SP_BG] login event. LocalProfileID: ")(timestamped_tail)?;
    Ok((profile_id, ()))
}

fn get_map_name(scenario_tail: &str) -> nom::IResult<&str, &str> {
    let (tail, front) = nom::bytes::complete::take_until1("\\")(scenario_tail)?;
    let (tail, _) = nom::bytes::complete::tag("\\")(tail)?;
    if let Ok((tail, front)) = get_map_name(tail) {
        return Ok((tail, front));
    }
    Ok((tail, front))
}

fn get_game_over(mod_param_tail: &str) -> nom::IResult<&str, &str> {
    let (duration, game_over_message) =
        nom::bytes::complete::tag("Game Over at frame ")(mod_param_tail)?;
    Ok((duration, game_over_message))
}

fn get_last_separated_by_space(line: &str) -> nom::IResult<&str, &str> {
    let (tail, front) = nom::bytes::complete::take_until(" ")(line)?;
    let (tail, _) = nom::bytes::complete::tag(" ")(tail)?;
    if let Ok((tail, _)) = get_last_separated_by_space(tail) {
        return Ok((tail, &line[0..(line.len() - tail.len() - 1)]));
    }
    Ok((tail, front))
}

fn get_till_last_tag<'a>(line: &'a str, tag: &'a str) -> nom::IResult<&'a str, &'a str> {
    let (tail, front) = nom::bytes::complete::take_until(tag)(line)?;
    let (tail, _) = nom::bytes::complete::tag(tag)(tail)?;
    if let Ok((front, tail)) = get_till_last_tag(tail, tag) {
        return Ok((front, tail));
    }
    Ok((front, tail))
}

fn get_without_leading_space(line: &str) -> nom::IResult<&str, ()> {
    let (without_space, _) = nom::bytes::complete::tag(" ")(line)?;
    Ok((without_space, ()))
}

/*fn test_logging_solution(line: &str) -> nom::IResult<&str, ()> {
  let test = nom::bytes::complete::tag("Applsdasdasded")(line);
  let result = match test {
    Ok((tail, _)) => tail,
    Err(e) => {
      info!("Failed!");
      return Err(e)
    }
  };
  Ok(("without_space", ()))
}*/
