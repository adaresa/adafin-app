/**
 * In a phone-sized window: past this a larger font cuts a narrow card's lines
 * to a few words and its badges off. iOS takes the closest Dynamic Type size.
 */
export const HERO_CARD_MAX_FONT_SCALE = 1.3;

/**
 * Material's compact width ends here; a card this wide gives Android's largest
 * font scale (2.0) about the room per letter a 411 wide phone gives the cap.
 */
export const HERO_UNCAPPED_WINDOW_WIDTH = 600;
