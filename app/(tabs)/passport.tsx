import { StyleSheet, View } from "react-native";

import PassportReaderComponent from "@/components/passport/passport-reader";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";

export default function PassportScreen() {
  return (
    <ThemedView style={styles.container}>
      <View style={styles.header}>
        <ThemedText type="title">Passport Reader</ThemedText>
        <ThemedText style={styles.subtitle}>
          Scan an ePassport by entering the MRZ details below and holding it to
          your device&apos;s NFC reader.
        </ThemedText>
      </View>
      <PassportReaderComponent />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
    paddingHorizontal: 0,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
    gap: 8,
  },
  subtitle: {
    fontSize: 14,
  },
});
