use serde::{Deserialize, Serialize, Serializer};
use std::fs;
use std::io::{self, ErrorKind, Write};
use std::path::Path;
use tempfile::NamedTempFile;

const BUDGET_FILE: &str = "preview-budget.txt";
const MIN_HUNDREDTHS: u32 = 50_000;
const MAX_HUNDREDTHS: u32 = 500_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Currency {
    Usdt,
    Usdc,
    Mec,
}

impl Currency {
    fn code(self) -> &'static str {
        match self {
            Self::Usdt => "USDT",
            Self::Usdc => "USDC",
            Self::Mec => "MEC",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Budget {
    #[serde(rename = "budget", serialize_with = "serialize_amount")]
    hundredths: u32,
    currency: Currency,
    saved: bool,
}

fn serialize_amount<S: Serializer>(hundredths: &u32, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_f64(f64::from(*hundredths) / 100.0)
}

fn parse_saved(text: &str) -> Option<Budget> {
    // New local files store the selected unit and an exact integer count of hundredths.
    // Legacy releases stored only a whole USDT amount, in increments of 50.
    let (currency, hundredths) = match text.trim().split_once(' ') {
        Some((code, digits)) => {
            let currency = match code {
                "USDT" => Currency::Usdt,
                "USDC" => Currency::Usdc,
                "MEC" => Currency::Mec,
                _ => return None,
            };
            (currency, digits.parse().ok()?)
        }
        None => {
            let whole = text.trim().parse::<u32>().ok()?;
            if whole % 50 != 0 {
                return None;
            }
            (Currency::Usdt, whole.checked_mul(100)?)
        }
    };
    (MIN_HUNDREDTHS..=MAX_HUNDREDTHS)
        .contains(&hundredths)
        .then_some(Budget { hundredths, currency, saved: true })
}

#[derive(Default)]
pub struct Session {
    active: Option<Budget>,
}

impl Session {
    pub fn enable(&mut self, directory: &Path) -> io::Result<Budget> {
        if let Some(current) = self.active {
            return Ok(current);
        }

        let initial = match fs::read_to_string(directory.join(BUDGET_FILE)) {
            Ok(text) => parse_saved(&text).ok_or_else(|| {
                io::Error::new(ErrorKind::InvalidData, "The saved budget could not be read.")
            })?,
            Err(error) if error.kind() == ErrorKind::NotFound => Budget {
                hundredths: 200_000,
                currency: Currency::Usdt,
                saved: false,
            },
            Err(error) => return Err(error),
        };
        self.active = Some(initial);
        Ok(initial)
    }

    pub fn save(&mut self, directory: &Path, amount: f64, currency: Currency) -> io::Result<Budget> {
        let current = self.active.ok_or_else(|| {
            io::Error::new(ErrorKind::PermissionDenied, "Enable protection first.")
        })?;

        let hundredths = (amount * 100.0).round() as u32;
        if !(MIN_HUNDREDTHS..=MAX_HUNDREDTHS).contains(&hundredths)
            || f64::from(hundredths) / 100.0 != amount
        {
            return Err(io::Error::new(
                ErrorKind::InvalidInput,
                "Choose 500 to 5,000 with up to two decimal places.",
            ));
        }
        let updated = Budget { hundredths, currency, saved: true };
        if current == updated {
            return Ok(current);
        }

        // Keep the confirmed amount and unit together until the replacement is complete.
        fs::create_dir_all(directory)?;
        let mut pending = NamedTempFile::new_in(directory)?;
        writeln!(pending, "{} {hundredths}", currency.code())?;
        pending.as_file().sync_all()?;
        pending.persist(directory.join(BUDGET_FILE))?;

        self.active = Some(updated);
        Ok(updated)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn activation_is_session_only_and_confirmed_amount_and_currency_survive_restart() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        let mut session = Session::default();
        assert_eq!(session.save(path, 500.0, Currency::Usdt).unwrap_err().kind(), ErrorKind::PermissionDenied);
        let draft = session.enable(path).unwrap();
        assert_eq!(draft, Budget { hundredths: 200_000, currency: Currency::Usdt, saved: false });
        assert_eq!(session.enable(path).unwrap(), draft);
        assert!(!path.join(BUDGET_FILE).exists());

        for (amount, hundredths, currency) in [
            (500.0, 50_000, Currency::Usdt),
            (2351.0, 235_100, Currency::Usdc),
            (2048.01, 204_801, Currency::Mec),
            (2048.01, 204_801, Currency::Usdc),
            (5000.0, 500_000, Currency::Usdc),
        ] {
            let saved = Budget { hundredths, currency, saved: true };
            assert_eq!(session.save(path, amount, currency).unwrap(), saved);
            assert_eq!(session.save(path, amount, currency).unwrap(), saved);
            assert_eq!(Session::default().enable(path).unwrap(), saved);
        }
    }

    #[test]
    fn legacy_budget_reads_as_usdt_and_can_be_updated_to_a_different_unit() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        fs::write(path.join(BUDGET_FILE), "3250\n").unwrap();
        let mut session = Session::default();
        assert_eq!(session.enable(path).unwrap(), Budget { hundredths: 325_000, currency: Currency::Usdt, saved: true });
        let updated = session.save(path, 3250.07, Currency::Mec).unwrap();
        assert_eq!(fs::read_to_string(path.join(BUDGET_FILE)).unwrap(), "MEC 325007\n");
        assert_eq!(Session::default().enable(path).unwrap(), updated);
    }

    #[test]
    fn rejected_or_failed_saves_leave_last_value_intact() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        let mut session = Session::default();
        session.enable(path).unwrap();
        let confirmed = session.save(path, 750.09, Currency::Mec).unwrap();
        for amount in [0.0, 499.99, 5000.01, 750.001, f64::NAN, f64::INFINITY] {
            assert_eq!(session.save(path, amount, Currency::Usdt).unwrap_err().kind(), ErrorKind::InvalidInput);
        }
        let invalid_directory = path.join(BUDGET_FILE);
        assert!(session.save(&invalid_directory, 900.0, Currency::Usdc).is_err());
        assert_eq!(session.enable(path).unwrap(), confirmed);
        assert_eq!(Session::default().enable(path).unwrap(), confirmed);
    }

    #[test]
    fn malformed_preferences_do_not_activate_the_session() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        for invalid in ["invalid", "2351", "-1", "5020", "ETH 200000", "USDC 49999", "MEC 2000.05"] {
            fs::write(path.join(BUDGET_FILE), invalid).unwrap();
            let mut session = Session::default();
            assert!(session.enable(path).is_err());
            assert_eq!(session.save(path, 500.0, Currency::Usdt).unwrap_err().kind(), ErrorKind::PermissionDenied);
        }
    }
}
