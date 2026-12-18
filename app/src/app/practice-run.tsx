import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { asActive, usePractice } from '../lib/practice';
import { loadProfile, type Profile } from '../lib/storage';
import { ActiveView } from '../screens/ActiveView';
import { useTheme } from '../ui/theme';

// The live screen of a practice run, drawn from memory instead of from the stored session.
export default function PracticeRun() {
    const { c } = useTheme();
    const run = usePractice();
    const [profile, setProfile] = useState<Profile | null>(null);

    useEffect(() => {
        loadProfile().then(setProfile, () => {});
    }, []);

    if (!run) return <Redirect href="/" />;
    if (!profile) return <View style={{ flex: 1, backgroundColor: c.ground }} />;
    return <ActiveView active={asActive(run)} profile={profile} tracking="background" refresh={() => {}} practice />;
}
