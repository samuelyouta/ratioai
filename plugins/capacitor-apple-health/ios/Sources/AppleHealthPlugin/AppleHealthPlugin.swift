import Foundation
import Capacitor
import HealthKit

/// Read-only bridge to Apple Health for active calories burned.
///
/// iPhone motion data, Apple Watch workouts and other fitness apps all write
/// active energy into Health, so one query covers every source. Nothing is
/// ever written back to Health.
@objc(AppleHealthPlugin)
public class AppleHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleHealthPlugin"
    public let jsName = "AppleHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getActiveEnergy", returnType: CAPPluginReturnPromise)
    ]

    /// Created on first use. Building it in `init` can abort launch when the
    /// HealthKit entitlement is missing from the installed profile.
    private var store: HKHealthStore?

    private func healthStore() -> HKHealthStore? {
        guard HKHealthStore.isHealthDataAvailable() else { return nil }
        if store == nil { store = HKHealthStore() }
        return store
    }

    private var activeEnergyType: HKQuantityType? {
        HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned)
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = activeEnergyType else {
            call.reject("Apple Health is not available on this device")
            return
        }
        guard let store = healthStore() else {
            call.reject("Apple Health is not available on this device")
            return
        }
        store.requestAuthorization(toShare: nil, read: [type]) { success, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            // HealthKit never reveals whether read access was granted, only that
            // the prompt finished, so a denied user simply reads back zero.
            call.resolve(["completed": success])
        }
    }

    @objc func getActiveEnergy(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = activeEnergyType else {
            call.resolve(["kilocalories": 0])
            return
        }
        guard let startMs = call.getDouble("startMs"), let endMs = call.getDouble("endMs"), endMs > startMs else {
            call.reject("startMs and endMs are required")
            return
        }
        let start = Date(timeIntervalSince1970: startMs / 1000)
        let end = Date(timeIntervalSince1970: endMs / 1000)
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let query = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, error in
            if let error = error as? HKError, error.code == .errorNoData {
                call.resolve(["kilocalories": 0])
                return
            }
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            let kcal = stats?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0
            call.resolve(["kilocalories": kcal])
        }
        guard let store = healthStore() else {
            call.resolve(["kilocalories": 0])
            return
        }
        store.execute(query)
    }
}
